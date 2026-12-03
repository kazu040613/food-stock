-- 通知の受け取り先が「どの端末・どのURLのアプリか」を見分けるための名前
alter table public.push_subscriptions add column if not exists device text;
