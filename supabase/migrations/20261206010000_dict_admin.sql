-- 管理者用ページから辞書を直せるようにする
-- ・直した内容(名前・種類・置き場所など)は app_private.dict_overrides に入れ、協力者の登録より優先する
-- ・「隠す」は消さずに辞書に出さないだけ(あとで戻せる)
-- ・何をどう直したかは app_private.dict_admin_log に残し、1つ前に戻せる
-- ・直す・隠す・戻すは「持ち主(マサカズ)が2段階認証でログインしているとき」だけ
-- ・各家庭が自分で登録した物は、その家庭の検索ではこれまでどおり自分の登録が出る

create table if not exists app_private.dict_overrides (
  code       text primary key,
  name       text,
  kind       text,
  cat        text,
  store      text,
  unit       text,
  hidden     boolean not null default false,
  updated_at timestamptz not null default now()
);
revoke all on app_private.dict_overrides from public, anon, authenticated;

create table if not exists app_private.dict_admin_log (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  code    text not null,
  action  text not null,          -- edit / hide / unhide / clear / undo
  before  jsonb,                  -- 直す前の dict_overrides の行(なければ null)
  after   jsonb                   -- 直した後の行(なければ null)
);
revoke all on app_private.dict_admin_log from public, anon, authenticated;

-- 持ち主が2段階認証でログインしているか
create or replace function app_private.is_owner_mfa() returns boolean
language sql stable security definer set search_path = '' as $$
  select app_private.is_app_owner() and coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
$$;
revoke all on function app_private.is_owner_mfa() from public, anon, authenticated;

-- 辞書の1件分の「みんなに見せる中身」(直した内容 > 2家庭一致 > 協力者の辞書づくり登録)。家庭の中身は返さない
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
    select * from base order by rank, updated_at desc limit 1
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

-- 辞書をひく:自分の家庭の登録 → (隠されていなければ)みんなに見せる中身
drop function if exists public.barcode_lookup(text);
create function public.barcode_lookup(p_code text)
returns table (name text, kind text, cat text, store text, type text, unit text, est int, pack_size int, pack_unit text)
language sql stable security definer set search_path = '' as $$
  with own as (
    select normalize(v.name, NFKC) as name, v.kind, v.cat, v.store, v.type, v.unit, v.est, v.pack_size, v.pack_unit
    from app_private.barcode_votes v
    where auth.uid() is not null and v.code = p_code
      and v.household_id in (select household_id from public.household_members where user_id = auth.uid())
    order by (v.source = 'dict') desc, v.updated_at desc
    limit 1
  ), pub as (
    select e.name, e.kind, e.cat, e.store, e.type, e.unit, e.est, e.pack_size, e.pack_unit
    from app_private.dict_effective(p_code) e
    where auth.uid() is not null and e.reason <> 'hidden' and e.name is not null
  )
  select * from own
  union all
  select * from pub where not exists (select 1 from own)
  limit 1
$$;
revoke all on function public.barcode_lookup(text) from public;
grant execute on function public.barcode_lookup(text) to authenticated;

-- 辞書に載っているバーコード(隠した物は除く、直して載せた物は含む)
create or replace function app_private.dict_listed_codes() returns table (code text)
language sql stable security definer set search_path = '' as $$
  with t as (
    select v.code, v.household_id, v.source, lower(regexp_replace(normalize(v.name, NFKC), '\s+', '', 'g')) as key
    from app_private.barcode_votes v
    where v.cat <> 'd_med' and app_private.trusted_household(v.household_id)
  ), listed as (
    select code from t where source = 'dict'
    union
    select code from t group by code, key having count(distinct household_id) >= 2
    union
    select code from app_private.dict_overrides where name is not null
  )
  select l.code from listed l
  where not exists (select 1 from app_private.dict_overrides o where o.code = l.code and o.hidden)
$$;
revoke all on function app_private.dict_listed_codes() from public, anon, authenticated;

-- ===== 管理者用ページから使う関数 =====

-- 一覧・検索(持ち主だけ。見るのは2段階認証なしでもOK)。隠した物も出す
create or replace function public.admin_dict_list(p_q text default '', p_limit int default 50)
returns table (code text, name text, kind text, cat text, store text, unit text, reason text, contributor text, updated_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare q text := btrim(coalesce(p_q, ''));
begin
  if not app_private.is_app_owner() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
  with codes as (
    select l.code from app_private.dict_listed_codes() l
    union
    select o.code from app_private.dict_overrides o
  )
  select c.code, e.name, e.kind, e.cat, e.store, e.unit, e.reason, e.contributor, e.updated_at
  from codes c
  cross join lateral app_private.dict_effective(c.code) e
  where q = ''
     or c.code like q || '%'
     or lower(normalize(e.name, NFKC)) like '%' || lower(normalize(q, NFKC)) || '%'
  order by e.updated_at desc nulls last
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end $$;
revoke all on function public.admin_dict_list(text, int) from public, anon;
grant execute on function public.admin_dict_list(text, int) to authenticated;

-- 内部用:直した内容を書いて、履歴を残す
create or replace function app_private.dict_override_write(p_code text, p_action text, p_row jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare before_row jsonb; after_row jsonb;
begin
  select to_jsonb(o) into before_row from app_private.dict_overrides o where o.code = p_code;
  if p_row is null then
    delete from app_private.dict_overrides where code = p_code;
  else
    insert into app_private.dict_overrides (code, name, kind, cat, store, unit, hidden, updated_at)
    values (p_code, p_row->>'name', p_row->>'kind', p_row->>'cat', p_row->>'store', p_row->>'unit',
            coalesce((p_row->>'hidden')::boolean, false), now())
    on conflict (code) do update set name = excluded.name, kind = excluded.kind, cat = excluded.cat,
      store = excluded.store, unit = excluded.unit, hidden = excluded.hidden, updated_at = now();
  end if;
  select to_jsonb(o) into after_row from app_private.dict_overrides o where o.code = p_code;
  insert into app_private.dict_admin_log (code, action, before, after) values (p_code, p_action, before_row, after_row);
end $$;
revoke all on function app_private.dict_override_write(text, text, jsonb) from public, anon, authenticated;

create or replace function app_private.require_owner_mfa() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_app_owner() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  if not app_private.is_owner_mfa() then
    raise exception 'mfa required' using errcode = '42501', hint = '2段階認証でログインしてください';
  end if;
end $$;
revoke all on function app_private.require_owner_mfa() from public, anon, authenticated;

-- 直す(名前・種類・置き場所・単位)
create or replace function public.admin_dict_set(p_code text, p_name text, p_kind text, p_cat text, p_store text, p_unit text)
returns void language plpgsql security definer set search_path = '' as $$
declare n text := btrim(regexp_replace(coalesce(p_name, ''), '\s+', ' ', 'g'));
begin
  perform app_private.require_owner_mfa();
  if p_code !~ '^[0-9]{8,14}$' then raise exception 'bad code'; end if;
  if char_length(n) not between 1 and 60 then raise exception 'bad name'; end if;
  if coalesce(p_kind, 'food') not in ('food', 'daily') then raise exception 'bad kind'; end if;
  if p_store is not null and p_store not in ('fridge', 'freezer', 'vege', 'room') then raise exception 'bad store'; end if;
  perform app_private.dict_override_write(p_code, 'edit', jsonb_build_object(
    'name', n, 'kind', coalesce(p_kind, 'food'), 'cat', nullif(btrim(coalesce(p_cat, '')), ''),
    'store', p_store, 'unit', nullif(btrim(coalesce(p_unit, '')), ''), 'hidden', false));
end $$;
revoke all on function public.admin_dict_set(text, text, text, text, text, text) from public, anon;
grant execute on function public.admin_dict_set(text, text, text, text, text, text) to authenticated;

-- 隠す / 隠すのをやめる(直した内容はそのまま)
create or replace function public.admin_dict_hide(p_code text, p_hidden boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare cur jsonb;
begin
  perform app_private.require_owner_mfa();
  select to_jsonb(o) into cur from app_private.dict_overrides o where o.code = p_code;
  if not p_hidden and (cur is null or not (cur->>'hidden')::boolean) then return; end if;
  if not p_hidden and cur->>'name' is null then
    -- 隠しただけ(直していない)なら、行ごと消して元どおり
    perform app_private.dict_override_write(p_code, 'unhide', null);
  else
    perform app_private.dict_override_write(p_code, case when p_hidden then 'hide' else 'unhide' end,
      coalesce(cur, jsonb_build_object('code', p_code)) || jsonb_build_object('hidden', p_hidden));
  end if;
end $$;
revoke all on function public.admin_dict_hide(text, boolean) from public, anon;
grant execute on function public.admin_dict_hide(text, boolean) to authenticated;

-- 直した内容を消して、協力者の登録どおりに戻す
create or replace function public.admin_dict_clear(p_code text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_owner_mfa();
  if not exists (select 1 from app_private.dict_overrides where code = p_code) then return; end if;
  perform app_private.dict_override_write(p_code, 'clear', null);
end $$;
revoke all on function public.admin_dict_clear(text) from public, anon;
grant execute on function public.admin_dict_clear(text) to authenticated;

-- 履歴(新しい順)
create or replace function public.admin_dict_log(p_limit int default 30)
returns table (id bigint, at timestamptz, code text, action text, before jsonb, after jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_app_owner() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query select l.id, l.at, l.code, l.action, l.before, l.after
    from app_private.dict_admin_log l order by l.id desc limit least(greatest(coalesce(p_limit, 30), 1), 200);
end $$;
revoke all on function public.admin_dict_log(int) from public, anon;
grant execute on function public.admin_dict_log(int) to authenticated;

-- 1つ前に戻す:履歴の「直す前」の状態にする(戻したことも履歴に残る)
create or replace function public.admin_dict_undo(p_id bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare r app_private.dict_admin_log;
begin
  perform app_private.require_owner_mfa();
  select * into r from app_private.dict_admin_log where id = p_id;
  if r.id is null then raise exception 'not found'; end if;
  perform app_private.dict_override_write(r.code, 'undo', r.before);
end $$;
revoke all on function public.admin_dict_undo(bigint) from public, anon;
grant execute on function public.admin_dict_undo(bigint) to authenticated;

-- 協力者の一覧(持ち主だけ):名前・状態・辞書づくりで登録した件数
create or replace function public.admin_contributors()
returns table (user_id uuid, name text, invited_by_name text, active boolean, is_admin boolean, dict_count int, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app_private.is_app_owner() then
    raise exception 'admin only' using errcode = '42501';
  end if;
  return query
  select c.user_id,
         coalesce((select m.display_name from public.household_members m where m.user_id = c.user_id order by m.joined_at limit 1), ''),
         coalesce((select m.display_name from public.household_members m where m.user_id = c.invited_by order by m.joined_at limit 1), ''),
         c.active, c.is_admin,
         (select count(*)::int from public.dict_entries d
          where d.household_id in (select m.household_id from public.household_members m where m.user_id = c.user_id)),
         c.created_at
  from app_private.dict_contributors c
  order by c.is_admin desc, c.created_at;
end $$;
revoke all on function public.admin_contributors() from public, anon;
grant execute on function public.admin_contributors() to authenticated;

-- 協力者を止める / 再開する(止めると、その人の家庭の登録はみんなの辞書から外れる。消えはしない)
create or replace function public.admin_contributor_set(p_user uuid, p_active boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app_private.require_owner_mfa();
  update app_private.dict_contributors set active = p_active where user_id = p_user and not is_admin;
end $$;
revoke all on function public.admin_contributor_set(uuid, boolean) from public, anon;
grant execute on function public.admin_contributor_set(uuid, boolean) to authenticated;
