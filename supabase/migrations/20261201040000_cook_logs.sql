-- 「作った!」の記録(使った分量のメモ)。次に同じ料理を作るとき、前回の分量を出す
create table if not exists public.cook_logs (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  recipe       text not null,                       -- 料理の名前
  amounts      jsonb not null default '{}'::jsonb,  -- 材料名 → 分量のメモ(「大さじ2」など)
  created_by   uuid default auth.uid() references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists cook_logs_recipe_idx on public.cook_logs(household_id, recipe, created_at desc);

alter table public.cook_logs enable row level security;
drop policy if exists "members all cook_logs" on public.cook_logs;
create policy "members all cook_logs" on public.cook_logs for all
  using (public.is_member(household_id)) with check (public.is_member(household_id));
grant select, insert, update, delete on public.cook_logs to authenticated;
