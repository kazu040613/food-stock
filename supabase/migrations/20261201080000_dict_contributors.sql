-- バーコード辞書の協力者(招待制)
-- ・辞書の票として数えるのは「管理者か、招待された協力者がいる家庭」の登録だけ
-- ・協力者は自分の招待コードを持ち、友達を招待できる(誰が誰を招待したか記録)
-- ・管理者は協力者を止められる(止めるとその人の家庭の票は数えられなくなる)

create table if not exists app_private.dict_contributors (
  user_id     uuid primary key references auth.users(id) on delete cascade,
  invite_code text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 10)),
  invited_by  uuid references auth.users(id) on delete set null,
  is_admin    boolean not null default false,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

-- 管理者 = いちばん最初に作られた家庭の作成者(このアプリを作った人)
insert into app_private.dict_contributors (user_id, is_admin)
select m.user_id, true
from public.household_members m join public.households h on h.id = m.household_id
where m.role = 'owner'
order by h.created_at
limit 1
on conflict (user_id) do update set is_admin = true, active = true;

-- 票を数えてよい家庭か
create or replace function app_private.trusted_household(hid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.household_members m
    join app_private.dict_contributors c on c.user_id = m.user_id and c.active
    where m.household_id = hid
  )
$$;

-- 辞書をひく(信頼できる家庭の票だけ、2家庭以上の一致、薬は除く)
create or replace function public.barcode_lookup(p_code text)
returns table (name text, kind text, cat text, store text, type text, unit text, est int)
language sql stable security definer set search_path = '' as $$
  with v as (
    select *, lower(regexp_replace(normalize(name, NFKC), '\s+', '', 'g')) as key
    from app_private.barcode_votes
    where auth.uid() is not null and code = p_code and cat <> 'd_med'
      and app_private.trusted_household(household_id)
  ), best as (
    select v.key, count(*) as n, max(v.updated_at) as last
    from v group by v.key
    having count(*) >= 2
    order by n desc, last desc
    limit 1
  )
  select normalize(v.name, NFKC), v.kind, v.cat, v.store, v.type, v.unit, v.est
  from v join best on best.key = v.key
  order by v.updated_at desc
  limit 1
$$;

-- 自分の状態と辞書の件数
create or replace function public.dict_status() returns json
language sql stable security definer set search_path = '' as $$
  with me as (
    select * from app_private.dict_contributors where user_id = auth.uid()
  ), t as (
    select v.code, lower(regexp_replace(normalize(v.name, NFKC), '\s+', '', 'g')) as key
    from app_private.barcode_votes v
    where v.cat <> 'd_med' and app_private.trusted_household(v.household_id)
  ), listed as (
    select count(distinct code) as n from (select code, key from t group by code, key having count(*) >= 2) x
  )
  select json_build_object(
    'role', case when (select is_admin from me) and (select active from me) then 'admin'
                 when (select active from me) then 'contributor'
                 when exists (select 1 from me) then 'stopped' else 'none' end,
    'code', (select invite_code from me where active),
    'listed', (select n from listed),
    'mine', (select count(*) from app_private.barcode_votes v
             where v.household_id in (select household_id from public.household_members where user_id = auth.uid()))
  )
  where auth.uid() is not null
$$;

-- 招待コードで協力者になる
create or replace function public.dict_join(p_code text) returns json
language plpgsql security definer set search_path = '' as $$
declare inviter uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists (select 1 from app_private.dict_contributors where user_id = auth.uid()) then
    return public.dict_status();   -- すでに参加済み(止められた人はそのまま)
  end if;
  select user_id into inviter from app_private.dict_contributors
  where invite_code = upper(btrim(p_code)) and active;
  if inviter is null then raise exception 'invalid code'; end if;
  insert into app_private.dict_contributors (user_id, invited_by) values (auth.uid(), inviter);
  return public.dict_status();
end $$;

-- 管理者:協力者の一覧
create or replace function public.dict_contributors()
returns table (user_id uuid, name text, invited_by_name text, active boolean, is_admin boolean, votes int, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.user_id,
         coalesce((select m.display_name from public.household_members m where m.user_id = c.user_id order by m.joined_at limit 1), ''),
         coalesce((select m.display_name from public.household_members m where m.user_id = c.invited_by order by m.joined_at limit 1), ''),
         c.active, c.is_admin,
         (select count(*)::int from app_private.barcode_votes v
          where v.household_id in (select household_id from public.household_members where user_id = c.user_id)),
         c.created_at
  from app_private.dict_contributors c
  where exists (select 1 from app_private.dict_contributors a where a.user_id = auth.uid() and a.is_admin and a.active)
  order by c.created_at
$$;

-- 管理者:協力者を止める/戻す(p_with_invited = その人が招待した人もまとめて)
create or replace function public.dict_set_active(p_user uuid, p_active boolean, p_with_invited boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from app_private.dict_contributors where user_id = auth.uid() and is_admin and active) then
    raise exception 'not admin';
  end if;
  update app_private.dict_contributors set active = p_active
  where not is_admin and (user_id = p_user or (p_with_invited and invited_by = p_user));
end $$;

revoke all on function app_private.trusted_household(uuid) from public;
revoke all on function public.dict_status() from public;
revoke all on function public.dict_join(text) from public;
revoke all on function public.dict_contributors() from public;
revoke all on function public.dict_set_active(uuid, boolean, boolean) from public;
grant execute on function public.dict_status() to authenticated;
grant execute on function public.dict_join(text) to authenticated;
grant execute on function public.dict_contributors() to authenticated;
grant execute on function public.dict_set_active(uuid, boolean, boolean) to authenticated;
