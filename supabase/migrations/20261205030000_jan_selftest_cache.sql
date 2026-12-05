-- 商品情報APIの接続確認(テスト用バーコード)の結果を覚えておく
-- ・ふつうは30分以内なら前の結果を返す(APIに届くのは30分に1回まで)
-- ・「更新」ボタン(force)でも、前の確認から1分たっていなければ前の結果を返す
create table if not exists app_private.jan_selftest (
  id         boolean primary key default true check (id),
  ok         boolean,
  info       text,
  checked_at timestamptz
);
revoke all on app_private.jan_selftest from public, anon, authenticated;
insert into app_private.jan_selftest (id) values (true) on conflict do nothing;

-- 今APIに問い合わせるべきか。問い合わせるときは「確認中」として時刻だけ先に進める(同時に何人開いても1回で済む)
create or replace function public.jan_selftest_claim(p_force boolean)
returns table (check_now boolean, ok boolean, info text, checked_at timestamptz)
language plpgsql security definer set search_path = '' as $$
declare r app_private.jan_selftest; keep interval;
begin
  keep := case when p_force then interval '1 minute' else interval '30 minutes' end;
  select * into r from app_private.jan_selftest where id for update;
  if r.checked_at is not null and r.checked_at > now() - keep then
    return query select false, r.ok, r.info, r.checked_at;
    return;
  end if;
  update app_private.jan_selftest set checked_at = now() where id;
  return query select true, r.ok, r.info, now();
end $$;

create or replace function public.jan_selftest_put(p_ok boolean, p_info text)
returns void
language sql security definer set search_path = '' as $$
  update app_private.jan_selftest set ok = p_ok, info = left(p_info, 120), checked_at = now() where id
$$;

revoke all on function public.jan_selftest_claim(boolean) from public, anon, authenticated;
revoke all on function public.jan_selftest_put(boolean, text) from public, anon, authenticated;
grant execute on function public.jan_selftest_claim(boolean) to service_role;
grant execute on function public.jan_selftest_put(boolean, text) to service_role;
