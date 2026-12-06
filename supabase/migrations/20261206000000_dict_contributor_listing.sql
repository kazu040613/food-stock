-- 辞書に載せるルールを変える
-- ・協力者(管理者を含む)が「辞書づくり」ページで登録した物は、1人でもすぐ辞書に載せる
-- ・家庭のアプリで登録した物は、今までどおり協力者の家庭が2つ以上同じ名前のときだけ載せる
-- ・自分の家庭が登録した物(辞書づくり・家庭のアプリどちらも)は、自分の検索にはすぐ出す
-- ・薬はみんなの辞書には載せない(自分の家庭の分は自分には出る)

-- 辞書に載っているバーコードの一覧(数を数えるため)
create or replace function app_private.dict_listed_codes() returns table (code text)
language sql stable security definer set search_path = '' as $$
  with t as (
    select v.code, v.household_id, v.source, lower(regexp_replace(normalize(v.name, NFKC), '\s+', '', 'g')) as key
    from app_private.barcode_votes v
    where v.cat <> 'd_med' and app_private.trusted_household(v.household_id)
  )
  select code from t where source = 'dict'
  union
  select code from t group by code, key having count(distinct household_id) >= 2
$$;
revoke all on function app_private.dict_listed_codes() from public, anon, authenticated;

drop function if exists public.barcode_lookup(text);
create function public.barcode_lookup(p_code text)
returns table (name text, kind text, cat text, store text, type text, unit text, est int, pack_size int, pack_unit text)
language sql stable security definer set search_path = '' as $$
  with mine as (
    select household_id from public.household_members where user_id = auth.uid()
  ), v as (
    select vv.*, lower(regexp_replace(normalize(vv.name, NFKC), '\s+', '', 'g')) as key,
           (vv.household_id in (select household_id from mine)) as own
    from app_private.barcode_votes vv
    where auth.uid() is not null and vv.code = p_code
  ), pub as (
    select * from v where cat <> 'd_med' and app_private.trusted_household(household_id)
  ), agreed as (
    select key, count(distinct household_id) as n, max(updated_at) as last
    from pub group by key having count(distinct household_id) >= 2
  ), pick as (
    -- 1. 自分の家庭の登録(辞書づくりを先に)
    select 1 as rank, v.* from v where v.own
    union all
    -- 2. 協力者の家庭2つ以上が同じ名前
    select 2, p.* from pub p join agreed a on a.key = p.key
    union all
    -- 3. 協力者が辞書づくりページで登録した物(1人でも)
    select 3, p.* from pub p where p.source = 'dict'
  )
  select normalize(name, NFKC), kind, cat, store, type, unit, est, pack_size, pack_unit
  from pick
  order by rank, (source = 'dict') desc, updated_at desc
  limit 1
$$;
revoke all on function public.barcode_lookup(text) from public;
grant execute on function public.barcode_lookup(text) to authenticated;

create or replace function public.dict_status() returns json
language sql stable security definer set search_path = '' as $$
  with me as (
    select * from app_private.dict_contributors where user_id = auth.uid()
  ), listed as (
    select count(*) as n from app_private.dict_listed_codes()
  )
  select json_build_object(
    'role', case when (select is_admin from me) and (select active from me) then 'admin'
                 when (select active from me) then 'contributor'
                 when exists (select 1 from me) then 'stopped' else 'none' end,
    'code', (select invite_code from me where active),
    'listed', (select n from listed),
    'mine', (select count(distinct v.code) from app_private.barcode_votes v
             where v.household_id in (select household_id from public.household_members where user_id = auth.uid()))
  )
  where auth.uid() is not null
$$;


-- 管理者用のまとめも新しい数え方に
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
    'health', health,
    'now', now()
  ) into res;
  return res;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
