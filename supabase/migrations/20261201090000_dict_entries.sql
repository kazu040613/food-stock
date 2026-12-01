-- 辞書づくり(/touroku)の登録を、家庭のバーコード記憶(barcodes)から分ける
-- ・辞書づくりで登録・修正・削除しても、本体アプリのバーコード記憶や在庫は変わらない
-- ・辞書の票は「家庭の登録(home)」と「辞書づくり(dict)」の両方から集めるが、
--   同じ家庭は何件あっても1票(家庭の数で数える)

create table if not exists public.dict_entries (
  household_id uuid not null references public.households(id) on delete cascade,
  code         text not null check (code ~ '^[0-9]{8,14}$'),
  name         text not null check (char_length(btrim(name)) between 1 and 60),
  kind         text not null default 'food' check (kind in ('food','daily')),
  cat          text not null default 'other',
  store        text not null default 'room',
  type         text not null default 'shomi',
  unit         text not null default '個',
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  updated_at   timestamptz not null default now(),
  primary key (household_id, code)
);
alter table public.dict_entries enable row level security;
drop policy if exists "members all dict_entries" on public.dict_entries;
create policy "members all dict_entries" on public.dict_entries
  for all to authenticated using (public.is_member(household_id)) with check (public.is_member(household_id));
grant select, insert, update, delete on public.dict_entries to authenticated;

-- 票に「どこからの登録か」を持たせる
alter table app_private.barcode_votes add column if not exists source text not null default 'home';
alter table app_private.barcode_votes drop constraint if exists barcode_votes_pkey;
alter table app_private.barcode_votes add primary key (code, household_id, source);

create or replace function app_private.barcode_vote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare src text := coalesce(tg_argv[0], 'home');
begin
  if tg_op = 'DELETE' then
    delete from app_private.barcode_votes where code = old.code and household_id = old.household_id and source = src;
    return old;
  end if;
  if new.code !~ '^[0-9]{8,14}$' or char_length(btrim(new.name)) not between 1 and 60 or new.cat = 'd_med' then
    delete from app_private.barcode_votes where code = new.code and household_id = new.household_id and source = src;
    return new;
  end if;
  insert into app_private.barcode_votes (code, household_id, source, name, kind, cat, store, type, unit, est, updated_at)
  values (new.code, new.household_id, src, btrim(new.name), coalesce(new.kind, 'food'), new.cat, new.store, new.type, new.unit,
          case when src = 'home' then (to_jsonb(new)->>'est')::int end, now())
  on conflict (code, household_id, source) do update set
    name = excluded.name, kind = excluded.kind, cat = excluded.cat, store = excluded.store,
    type = excluded.type, unit = excluded.unit, est = excluded.est, updated_at = now();
  return new;
end $$;
revoke all on function app_private.barcode_vote() from public;

drop trigger if exists barcode_vote on public.barcodes;
create trigger barcode_vote after insert or update or delete on public.barcodes
  for each row execute function app_private.barcode_vote('home');
drop trigger if exists dict_vote on public.dict_entries;
create trigger dict_vote after insert or update or delete on public.dict_entries
  for each row execute function app_private.barcode_vote('dict');

-- 友達の「辞書づくり」家庭(在庫なし)で登録されたものは、辞書づくり側へ移す
insert into public.dict_entries (household_id, code, name, kind, cat, store, type, unit, updated_at)
select b.household_id, b.code, btrim(b.name), coalesce(b.kind, 'food'), b.cat, b.store, b.type, b.unit, b.updated_at
from public.barcodes b join public.households h on h.id = b.household_id
where h.name = '辞書づくり'
  and not exists (select 1 from public.items i where i.household_id = h.id)
  and b.code ~ '^[0-9]{8,14}$' and char_length(btrim(b.name)) between 1 and 60
on conflict do nothing;
delete from public.barcodes b using public.households h
where h.id = b.household_id and h.name = '辞書づくり'
  and not exists (select 1 from public.items i where i.household_id = h.id);

-- 辞書をひく:同じ名前を付けた「家庭の数」で数える
create or replace function public.barcode_lookup(p_code text)
returns table (name text, kind text, cat text, store text, type text, unit text, est int)
language sql stable security definer set search_path = '' as $$
  with v as (
    select *, lower(regexp_replace(normalize(name, NFKC), '\s+', '', 'g')) as key
    from app_private.barcode_votes
    where auth.uid() is not null and code = p_code and cat <> 'd_med'
      and app_private.trusted_household(household_id)
  ), best as (
    select v.key, count(distinct v.household_id) as n, max(v.updated_at) as last
    from v group by v.key
    having count(distinct v.household_id) >= 2
    order by n desc, last desc
    limit 1
  )
  select normalize(v.name, NFKC), v.kind, v.cat, v.store, v.type, v.unit, v.est
  from v join best on best.key = v.key
  order by v.updated_at desc
  limit 1
$$;

create or replace function public.dict_status() returns json
language sql stable security definer set search_path = '' as $$
  with me as (
    select * from app_private.dict_contributors where user_id = auth.uid()
  ), t as (
    select v.code, v.household_id, lower(regexp_replace(normalize(v.name, NFKC), '\s+', '', 'g')) as key
    from app_private.barcode_votes v
    where v.cat <> 'd_med' and app_private.trusted_household(v.household_id)
  ), listed as (
    select count(distinct code) as n from (select code, key from t group by code, key having count(distinct household_id) >= 2) x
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

create or replace function public.dict_contributors()
returns table (user_id uuid, name text, invited_by_name text, active boolean, is_admin boolean, votes int, created_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.user_id,
         coalesce((select m.display_name from public.household_members m where m.user_id = c.user_id order by m.joined_at limit 1), ''),
         coalesce((select m.display_name from public.household_members m where m.user_id = c.invited_by order by m.joined_at limit 1), ''),
         c.active, c.is_admin,
         (select count(distinct v.code)::int from app_private.barcode_votes v
          where v.household_id in (select household_id from public.household_members where user_id = c.user_id)),
         c.created_at
  from app_private.dict_contributors c
  where exists (select 1 from app_private.dict_contributors a where a.user_id = auth.uid() and a.is_admin and a.active)
  order by c.created_at
$$;
