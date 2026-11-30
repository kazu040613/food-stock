-- 買い物リスト(家族で共有)
create table if not exists public.shopping_items (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name         text not null,
  cat          text not null default 'other',          -- 売り場の順に並べるためのカテゴリ
  note         text not null default '',               -- 数やメモ(「2本」「安ければ」など)
  checked      boolean not null default false,         -- カゴに入れた
  source       text not null default 'manual' check (source in ('manual','low','used','recipe')),
  source_note  text not null default '',               -- 「親子丼」など、どこから入ったか
  item_id      uuid references public.items(id) on delete set null,  -- 残りわずかの食品
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists shopping_items_household_idx on public.shopping_items(household_id);
create unique index if not exists shopping_items_low_unique on public.shopping_items(item_id) where source = 'low';

alter table public.shopping_items enable row level security;
drop policy if exists "members all shopping" on public.shopping_items;
create policy "members all shopping" on public.shopping_items for all
  using (public.is_member(household_id)) with check (public.is_member(household_id));
grant select, insert, update, delete on public.shopping_items to authenticated;

alter table public.shopping_items replica identity full;
do $$
begin
  begin alter publication supabase_realtime add table public.shopping_items; exception when duplicate_object then null; end;
end $$;

-- すでに「残りわずか」の印が付いている食品を、買い物リストに入れておく
insert into public.shopping_items (household_id, name, cat, source, item_id)
select i.household_id, i.name, i.cat, 'low', i.id
from public.items i
where i.low_at is not null
  and not exists (select 1 from public.shopping_items s where s.item_id = i.id and s.source = 'low');
