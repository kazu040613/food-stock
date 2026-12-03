-- 商品情報API(TanaHaru Networks)の結果を保存して使い回す+呼び出し回数の制限
-- ・API の利用条件で「自らのアプリ・サービスでの保存・利用」は許可不要。第三者への公開・配布はしない
-- ・中身は Edge Function(jan)からだけ読み書きする(service_role 専用の関数)

create table if not exists app_private.jan_cache (
  code         text primary key check (code ~ '^[0-9]{8,14}$'),
  found        boolean not null,
  display_name text,
  name         text,
  maker        text,
  genre        text,
  fetched_at   timestamptz not null default now()
);

create table if not exists app_private.jan_calls (
  user_id uuid not null,
  at      timestamptz not null default now()
);
create index if not exists jan_calls_user_at on app_private.jan_calls (user_id, at);

-- 保存済みの結果(見つかったものは30日、見つからなかったものは7日だけ使う)
create or replace function public.jan_cache_get(p_code text)
returns table (found boolean, display_name text, name text, maker text, genre text)
language sql stable security definer set search_path = '' as $$
  select c.found, c.display_name, c.name, c.maker, c.genre
  from app_private.jan_cache c
  where c.code = p_code
    and c.fetched_at > now() - case when c.found then interval '30 days' else interval '7 days' end
$$;

create or replace function public.jan_cache_put(p_code text, p_found boolean, p_display_name text, p_name text, p_maker text, p_genre text)
returns void
language sql security definer set search_path = '' as $$
  insert into app_private.jan_cache (code, found, display_name, name, maker, genre, fetched_at)
  values (p_code, p_found, p_display_name, p_name, p_maker, p_genre, now())
  on conflict (code) do update set found = excluded.found, display_name = excluded.display_name, name = excluded.name,
    maker = excluded.maker, genre = excluded.genre, fetched_at = now()
$$;

-- 1人あたり1分に p_limit 回まで。超えたら false
create or replace function public.jan_rate_ok(p_user uuid, p_limit int default 20)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  delete from app_private.jan_calls where at < now() - interval '10 minutes';
  select count(*) into n from app_private.jan_calls where user_id = p_user and at > now() - interval '1 minute';
  if n >= p_limit then return false; end if;
  insert into app_private.jan_calls (user_id) values (p_user);
  return true;
end $$;

revoke all on function public.jan_cache_get(text) from public, anon, authenticated;
revoke all on function public.jan_cache_put(text, boolean, text, text, text, text) from public, anon, authenticated;
revoke all on function public.jan_rate_ok(uuid, int) from public, anon, authenticated;
grant execute on function public.jan_cache_get(text) to service_role;
grant execute on function public.jan_cache_put(text, boolean, text, text, text, text) to service_role;
grant execute on function public.jan_rate_ok(uuid, int) to service_role;
