-- 数量を小数に(「半分使った」用)
alter table public.items alter column qty type numeric(8,2) using qty::numeric;

-- わが家のレシピ
create table if not exists public.household_recipes (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name         text not null,
  emoji        text not null default '🍳',
  need         text[] not null default '{}',  -- 必ず使う材料
  opt          text[] not null default '{}',  -- あれば使う材料
  memo         text not null default '',      -- 作り方のメモやURL
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists household_recipes_household_idx on public.household_recipes(household_id);

drop trigger if exists household_recipes_touch on public.household_recipes;
create trigger household_recipes_touch before update on public.household_recipes
  for each row execute function public.touch_updated_at();

alter table public.household_recipes enable row level security;
drop policy if exists "members all recipes" on public.household_recipes;
create policy "members all recipes" on public.household_recipes for all
  using (public.is_member(household_id)) with check (public.is_member(household_id));
grant select, insert, update, delete on public.household_recipes to authenticated;

alter table public.household_recipes replica identity full;
do $$
begin
  begin alter publication supabase_realtime add table public.household_recipes; exception when duplicate_object then null; end;
end $$;
