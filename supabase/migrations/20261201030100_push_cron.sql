-- 毎時0分に notify を呼ぶ(関数の中で、その時間に届けたいスマホにだけ送る)
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'food-stock-notify',
  '0 * * * *',
  $job$
  select net.http_post(
    url := 'https://arcwncspzbzwtigxypwc.supabase.co/functions/v1/notify',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-token', (select value from app_private.config where key = 'cron_token')
    ),
    body := '{"action":"cron"}'::jsonb,
    timeout_milliseconds := 30000
  );
  $job$
);
