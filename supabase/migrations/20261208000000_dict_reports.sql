-- 辞書の名前は「最初に登録した協力者」のもの + 協力者から管理者への「直してほしい」知らせ
-- ・あとから別の協力者が違う名前で登録しても、辞書の名前は変わらない(直せるのは管理者だけ)
-- ・協力者は、辞書の名前が違うときに「直してほしい」を送れる。管理者用ページの専用ページで見て直す

-- 登録した日時(最初の1回)。これまでの分は最後に直した日時で埋める
alter table app_private.barcode_votes add column if not exists created_at timestamptz;
update app_private.barcode_votes set created_at = updated_at where created_at is null;
alter table app_private.barcode_votes alter column created_at set default now();
alter table app_private.barcode_votes alter column created_at set not null;

create or replace function app_private.dict_effective(p_code text)
returns table (name text, kind text, cat text, store text, type text, unit text, est int, pack_size int, pack_unit text,
               reason text, contributor text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  with v as (
    select vv.*, lower(regexp_replace(normalize(vv.name, NFKC), '\s+', '', 'g')) as key
    from app_private.barcode_votes vv
    where vv.code = p_code and vv.cat <> 'd_med' and app_private.trusted_household(vv.household_id)
  ), agreed as (
    select key from v group by key having count(distinct household_id) >= 2
  ), base as (
    select 2 as rank, 'agreed' as reason, v.* from v join agreed a on a.key = v.key
    union all
    select 3, 'dict', v.* from v where v.source = 'dict'
  ), b as (
    -- 2家庭一致は新しい登録、協力者の登録は「最初に登録した人」を使う(あとから別の名前で登録されても変わらない。変えるのは管理者だけ)
    select * from base order by rank, case when rank = 2 then updated_at end desc nulls last, created_at asc limit 1
  ), o as (
    select * from app_private.dict_overrides where code = p_code
  )
  select normalize(coalesce(o.name, b.name), NFKC), coalesce(o.kind, b.kind), coalesce(o.cat, b.cat), coalesce(o.store, b.store),
         b.type, coalesce(o.unit, b.unit), b.est, b.pack_size, b.pack_unit,
         case when o.hidden then 'hidden' when o.name is not null then 'edited' else b.reason end,
         case when b.reason = 'dict' then (
           select m.display_name from public.household_members m
           join app_private.dict_contributors c on c.user_id = m.user_id
           where m.household_id = b.household_id order by c.is_admin desc, m.joined_at limit 1) end,
         greatest(o.updated_at, b.updated_at)
  from (select 1) one
  left join b on true
  left join o on true
  where b.name is not null or o.name is not null
$$;
revoke all on function app_private.dict_effective(text) from public, anon, authenticated;


-- 辞書づくり用:このバーコードがみんなの辞書に載っているか(載っていれば中身)。隠した物は返さない
create or replace function public.dict_listed_entry(p_code text)
returns table (name text, kind text, cat text, store text, unit text, pack_size int, pack_unit text, reason text, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select e.name, e.kind, e.cat, e.store, e.unit, e.pack_size, e.pack_unit, e.reason, e.updated_at
  from app_private.dict_effective(p_code) e
  where auth.uid() is not null and e.reason <> 'hidden' and e.name is not null
$$;
revoke all on function public.dict_listed_entry(text) from public, anon;
grant execute on function public.dict_listed_entry(text) to authenticated;

-- 「直してほしい」の知らせ
create table if not exists app_private.dict_reports (
  id          bigint generated always as identity primary key,
  code        text not null check (code ~ '^[0-9]{8,14}$'),
  reporter    uuid not null references auth.users(id) on delete cascade,
  shown_name  text,                       -- 知らせたときに辞書に出ていた名前
  suggest     text not null check (char_length(suggest) between 1 and 60),
  note        text check (char_length(note) <= 200),
  status      text not null default 'open' check (status in ('open', 'done', 'dismissed')),
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);
create unique index if not exists dict_reports_one_open on app_private.dict_reports (code, reporter) where status = 'open';
revoke all on app_private.dict_reports from public, anon, authenticated;

-- 協力者が送る(同じ商品は1人1件。送り直すと上書き)
create or replace function public.dict_report(p_code text, p_suggest text, p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare s text := btrim(regexp_replace(coalesce(p_suggest, ''), '\s+', ' ', 'g'));
        n text := nullif(btrim(coalesce(p_note, '')), '');
        cur text;
begin
  if not exists (select 1 from app_private.dict_contributors c where c.user_id = auth.uid() and c.active) then
    raise exception 'contributors only' using errcode = '42501';
  end if;
  if p_code !~ '^[0-9]{8,14}$' then raise exception 'bad code'; end if;
  if char_length(s) not between 1 and 60 then raise exception 'bad name'; end if;
  if n is not null and char_length(n) > 200 then raise exception 'bad note'; end if;
  select e.name into cur from app_private.dict_effective(p_code) e where e.reason <> 'hidden';
  if cur is null then raise exception 'not listed'; end if;
  if (select count(*) from app_private.dict_reports r where r.reporter = auth.uid() and r.status = 'open') >= 30 then
    raise exception 'too many';
  end if;
  insert into app_private.dict_reports (code, reporter, shown_name, suggest, note)
  values (p_code, auth.uid(), cur, s, n)
  on conflict (code, reporter) where status = 'open'
  do update set suggest = excluded.suggest, note = excluded.note, shown_name = excluded.shown_name, created_at = now();
end $$;
revoke all on function public.dict_report(text, text, text) from public, anon;
grant execute on function public.dict_report(text, text, text) to authenticated;

-- 管理者用:知らせの一覧(status で絞る、p_id で1件だけ)
create or replace function public.admin_reports(p_status text default 'open', p_id bigint default null)
returns table (id bigint, code text, shown_name text, current_name text, suggest text, note text, reporter_name text,
               status text, created_at timestamptz, resolved_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_app_owner() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
  select r.id, r.code, r.shown_name,
         (select e.name from app_private.dict_effective(r.code) e),
         r.suggest, r.note,
         coalesce((select m.display_name from public.household_members m where m.user_id = r.reporter order by m.joined_at limit 1), ''),
         r.status, r.created_at, r.resolved_at
  from app_private.dict_reports r
  where (p_id is not null and r.id = p_id)
     or (p_id is null and (coalesce(p_status, 'open') = 'all' or r.status = coalesce(p_status, 'open')))
  order by case when r.status = 'open' then 0 else 1 end, coalesce(r.resolved_at, r.created_at) desc
  limit 200;
end $$;
revoke all on function public.admin_reports(text, bigint) from public, anon;
grant execute on function public.admin_reports(text, bigint) to authenticated;

-- 管理者用:直す(p_apply=true、名前は p_name か知らせの名前) / このままにする(false)
create or replace function public.admin_report_resolve(p_id bigint, p_apply boolean, p_name text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare r app_private.dict_reports; e record;
begin
  perform app_private.require_owner_mfa();
  select * into r from app_private.dict_reports where id = p_id;
  if r.id is null then raise exception 'not found'; end if;
  if r.status <> 'open' then raise exception 'already resolved'; end if;
  if p_apply then
    select * into e from app_private.dict_effective(r.code);
    perform public.admin_dict_set(r.code, coalesce(nullif(btrim(coalesce(p_name, '')), ''), r.suggest),
      coalesce(e.kind, 'food'), e.cat, e.store, e.unit);
  end if;
  update app_private.dict_reports set status = case when p_apply then 'done' else 'dismissed' end, resolved_at = now()
  where id = p_id;
end $$;
revoke all on function public.admin_report_resolve(bigint, boolean, text) from public, anon;
grant execute on function public.admin_report_resolve(bigint, boolean, text) to authenticated;

-- 管理者用のまとめに「未対応の知らせ」の件数
create or replace function public.admin_stats() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  res json; health json; users_total int; users_new json;
begin
  if not app_private.is_app_owner() then
    raise exception 'admin only' using errcode = '42501';
  end if;

  -- ログインの利用者数(作られた日ごとの件数だけ)
  begin
    select count(*) into users_total from auth.users;
    select coalesce(json_agg(json_build_object('day', d, 'n', n) order by d), '[]') into users_new from (
      select (created_at at time zone 'Asia/Tokyo')::date d, count(*) n from auth.users
      where created_at > now() - interval '14 days' group by 1
    ) x;
  exception when others then users_total := null; users_new := '[]';
  end;

  -- 毎時のお知らせの状態(cron が無い環境では空)
  begin
    health := public.app_health();
  exception when others then health := null;
  end;

  select json_build_object(
    'households', (select count(*) from public.households),
    'households_active7', (select count(distinct household_id) from public.items where updated_at > now() - interval '7 days'),
    'members', (select count(*) from public.household_members),
    'users', users_total,
    'users_new14', users_new,
    'items_food', (select count(*) from public.items where coalesce(kind, 'food') <> 'daily'),
    'items_daily', (select count(*) from public.items where kind = 'daily'),
    'items_new7', (select count(*) from public.items where created_at > now() - interval '7 days'),
    'items_new14', (select coalesce(json_agg(json_build_object('day', d, 'n', n) order by d), '[]') from (
      select (created_at at time zone 'Asia/Tokyo')::date d, count(*) n from public.items
      where created_at > now() - interval '14 days' group by 1) x),
    'shopping_open', (select count(*) from public.shopping_items where not checked),
    'barcodes', (select count(*) from public.barcodes),
    'dict_codes', (select count(distinct code) from app_private.barcode_votes),
    'dict_listed', (select count(*) from app_private.dict_listed_codes()),
    'dict_entries', (select count(*) from public.dict_entries),
    'contributors', (select count(*) from app_private.dict_contributors where active),
    'push_subs', (select count(*) from public.push_subscriptions where enabled),
    'push_sent_today', (select count(*) from public.push_subscriptions where enabled and last_sent = (now() at time zone 'Asia/Tokyo')::date),
    'jan_found', (select count(*) from app_private.jan_cache c where c.found),
    'jan_not_found', (select count(*) from app_private.jan_cache c where not c.found),
    'jan_calls24', (select count(*) from app_private.jan_calls where at > now() - interval '24 hours'),
    'households_using', (select count(distinct household_id) from public.items),
    'push_households', (select count(distinct household_id) from public.push_subscriptions where enabled),
    'features30', (select coalesce(json_object_agg(feature, n), '{}') from (
      select f.feature, count(distinct f.household_id) n from app_private.feature_days f
      where f.day > (now() at time zone 'Asia/Tokyo')::date - 30 group by f.feature) x),
    'reports_open', (select count(*) from app_private.dict_reports r where r.status = 'open'),
    'health', health,
    'now', now()
  ) into res;
  return res;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
