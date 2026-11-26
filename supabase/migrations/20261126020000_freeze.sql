-- 冷凍・解凍の記録
alter table public.items add column if not exists frozen_at   date;
alter table public.items add column if not exists frozen_days int;
alter table public.items add column if not exists thawed_at   date;
