-- 設定画面に「管理者用ページを開く」ボタンを出すかどうか(アプリの持ち主=マサカズのアカウントだけ true)
-- ボタンを隠すのは見た目だけ。管理者用ページの中身は、これまでどおり各関数が持ち主か確かめる
create or replace function public.am_i_app_owner() returns boolean
language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and app_private.is_app_owner()
$$;
revoke all on function public.am_i_app_owner() from public, anon;
grant execute on function public.am_i_app_owner() to authenticated;
