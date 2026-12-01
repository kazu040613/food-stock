-- =========================================================
-- 期限のお知らせ(プッシュ通知)
-- =========================================================

-- 食品・日用品の「期限の日」(アプリが計算して保存。お知らせで使う)
alter table public.items add column if not exists due date;

-- スマホごとのお知らせの登録
create table if not exists public.push_subscriptions (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null default auth.uid() references auth.users(id) on delete cascade,
  household_id uuid not null references public.households(id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  hour         int  not null default 7 check (hour between 0 and 23), -- 日本時間の何時に届けるか
  enabled      boolean not null default true,
  last_sent    date,                                                    -- 最後に送った日(1日1回)
  created_at   timestamptz not null default now()
);
create index if not exists push_subscriptions_hour_idx on public.push_subscriptions(hour) where enabled;

alter table public.push_subscriptions enable row level security;
drop policy if exists "own push subscriptions" on public.push_subscriptions;
create policy "own push subscriptions" on public.push_subscriptions for all
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and public.is_member(household_id));
grant select, insert, update, delete on public.push_subscriptions to authenticated;

-- アプリの外から見えない設定置き場(通知の鍵、定期実行の合言葉)
create schema if not exists app_private;
revoke all on schema app_private from public;
create table if not exists app_private.config (key text primary key, value text not null);
insert into app_private.config(key, value)
  values ('cron_token', replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''))
  on conflict (key) do nothing;

-- サーバーの関数(notify)だけが使える読み書き
create or replace function public.push_config() returns json
language sql security definer set search_path = '' as $$
  select coalesce(json_object_agg(key, value), '{}'::json) from app_private.config
$$;
create or replace function public.push_set_config(k text, v text) returns void
language sql security definer set search_path = '' as $$
  insert into app_private.config(key, value) values (k, v)
  on conflict (key) do update set value = excluded.value
$$;
revoke all on function public.push_config() from public, anon, authenticated;
revoke all on function public.push_set_config(text, text) from public, anon, authenticated;
grant execute on function public.push_config() to service_role;
grant execute on function public.push_set_config(text, text) to service_role;
