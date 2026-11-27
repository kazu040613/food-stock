-- 「そろそろなくなる」の印(付けた日)
alter table public.items add column if not exists low_at date;
