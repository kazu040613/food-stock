-- =========================================================
-- おうち食品ストック:データベースの初期設定
-- GitHub の main に入ると Supabase が自動で適用します(手動なら SQL Editor で Run)。
-- 何度実行しても壊れないように書いてあります。
-- =========================================================

-- ---------- 世帯(家) ----------
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'わが家',
  invite_code text not null unique default substr(md5(random()::text || clock_timestamp()::text), 1, 12),
  categories  jsonb not null default '[
    {"id":"veg","name":"野菜・果物","icon":"🥬"},
    {"id":"meat","name":"肉・魚","icon":"🍖"},
    {"id":"dairy","name":"乳製品・卵","icon":"🥚"},
    {"id":"season","name":"調味料","icon":"🧂"},
    {"id":"staple","name":"主食・麺","icon":"🍚"},
    {"id":"frozen","name":"冷凍食品","icon":"❄️"},
    {"id":"processed","name":"加工品・缶詰","icon":"🥫"},
    {"id":"snack","name":"お菓子・飲料","icon":"🍪"},
    {"id":"other","name":"その他","icon":"📦"}
  ]'::jsonb,
  created_at  timestamptz not null default now()
);

-- ---------- 世帯のメンバー ----------
create table if not exists public.household_members (
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  display_name text not null default '',
  role         text not null default 'member' check (role in ('owner','member')),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);

-- ---------- 食品 ----------
create table if not exists public.items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name         text not null,
  cat          text not null default 'other',
  store        text not null default 'fridge' check (store in ('fridge','vege','freezer','room')),
  type         text not null default 'shomi' check (type in ('shomi','shohi','bought')),
  date         date not null default current_date,
  est          int,
  qty          int not null default 1 check (qty >= 0),
  unit         text not null default '個',
  memo         text not null default '',
  opened       boolean not null default false,
  opened_at    date,
  code         text,
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists items_household_idx on public.items(household_id);

-- ---------- バーコード辞書(世帯ごとに学習) ----------
create table if not exists public.barcodes (
  household_id uuid not null references public.households(id) on delete cascade,
  code         text not null,
  name         text not null,
  cat          text not null default 'other',
  store        text not null default 'fridge',
  type         text not null default 'shomi',
  unit         text not null default '個',
  est          int,
  updated_at   timestamptz not null default now(),
  primary key (household_id, code)
);

-- ---------- 更新日時を自動で入れる ----------
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin new.updated_at = now(); return new; end; $$;

drop trigger if exists items_touch on public.items;
create trigger items_touch before update on public.items
  for each row execute function public.touch_updated_at();

-- ---------- 「この世帯のメンバーか?」を判定する関数 ----------
create or replace function public.is_member(hid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = auth.uid()
  );
$$;

-- ---------- 世帯を作る ----------
create or replace function public.create_household(p_name text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.households(name) values (coalesce(nullif(trim(p_name), ''), 'わが家'))
    returning id into hid;
  insert into public.household_members(household_id, user_id, display_name, role)
    values (hid, auth.uid(), coalesce(p_display_name, ''), 'owner');
  return hid;
end; $$;

-- ---------- 招待コードで世帯に参加する ----------
create or replace function public.join_household(p_code text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select id into hid from public.households where invite_code = trim(p_code);
  if hid is null then raise exception 'invalid invite code'; end if;
  insert into public.household_members(household_id, user_id, display_name)
    values (hid, auth.uid(), coalesce(p_display_name, ''))
    on conflict (household_id, user_id) do nothing;
  return hid;
end; $$;

-- ---------- 招待コードを作り直す(古いリンクを無効にする) ----------
create or replace function public.regenerate_invite(p_household uuid)
returns text language plpgsql security definer set search_path = public as $$
declare code text;
begin
  if not public.is_member(p_household) then raise exception 'forbidden'; end if;
  code := substr(md5(random()::text || clock_timestamp()::text), 1, 12);
  update public.households set invite_code = code where id = p_household;
  return code;
end; $$;

-- ---------- 行レベルセキュリティ(他の家のデータは見えない) ----------
alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.items             enable row level security;
alter table public.barcodes          enable row level security;

drop policy if exists "members read household"   on public.households;
drop policy if exists "members update household" on public.households;
create policy "members read household"   on public.households for select using (public.is_member(id));
create policy "members update household" on public.households for update using (public.is_member(id)) with check (public.is_member(id));

drop policy if exists "members read members" on public.household_members;
drop policy if exists "update own member"    on public.household_members;
drop policy if exists "leave household"      on public.household_members;
create policy "members read members" on public.household_members for select using (public.is_member(household_id));
create policy "update own member"    on public.household_members for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "leave household"      on public.household_members for delete using (user_id = auth.uid());

drop policy if exists "members all items" on public.items;
create policy "members all items" on public.items for all
  using (public.is_member(household_id)) with check (public.is_member(household_id));

drop policy if exists "members all barcodes" on public.barcodes;
create policy "members all barcodes" on public.barcodes for all
  using (public.is_member(household_id)) with check (public.is_member(household_id));

grant select, insert, update, delete on public.households, public.household_members, public.items, public.barcodes to authenticated;
grant execute on function public.is_member(uuid)               to authenticated;
grant execute on function public.create_household(text, text)  to authenticated;
grant execute on function public.join_household(text, text)    to authenticated;
grant execute on function public.regenerate_invite(uuid)       to authenticated;

-- ---------- リアルタイム同期(家族の変更がすぐ反映される) ----------
alter table public.items    replica identity full;
alter table public.barcodes replica identity full;
do $$
begin
  begin alter publication supabase_realtime add table public.items;      exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.barcodes;   exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.households; exception when duplicate_object then null; end;
end $$;
