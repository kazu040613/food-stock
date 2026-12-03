-- 定期チェック用:毎時のお知らせ(cron)がちゃんと動いているかを返す(中身のデータは返さない)
create or replace function public.app_health() returns json
language plpgsql security definer set search_path = '' as $$
declare
  j_active boolean; last_end timestamptz; last_status text; http_code int; http_at timestamptz; http_err text;
begin
  select active into j_active from cron.job where jobname = 'food-stock-notify';
  select d.end_time, d.status into last_end, last_status
    from cron.job_run_details d join cron.job j on j.jobid = d.jobid
    where j.jobname = 'food-stock-notify' order by d.start_time desc limit 1;
  begin
    -- pg_net の応答記録(数時間で消える)から、notify を呼んだ最新の結果
    select r.status_code, r.created, r.error_msg into http_code, http_at, http_err
      from net._http_response r order by r.created desc limit 1;
  exception when others then http_code := null;
  end;
  return json_build_object(
    'cron_active', coalesce(j_active, false),
    'cron_last_run', last_end,
    'cron_last_status', last_status,
    'http_status', http_code,
    'http_at', http_at,
    'http_error', left(http_err, 200),
    'now', now()
  );
end $$;
revoke all on function public.app_health() from public, anon, authenticated;
grant execute on function public.app_health() to service_role;
