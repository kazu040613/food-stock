-- 管理者用ページ(/admin)のための数字のまとめ
-- ・管理者(辞書づくりの管理者)だけが呼べる
-- ・各家庭の中身(名前・食品名など)は返さない。件数などのまとめだけ
create or replace function public.admin_stats() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  res json; health json; users_total int; users_new json;
begin
  if not exists (
    select 1 from app_private.dict_contributors c
    where c.user_id = auth.uid() and c.is_admin and c.active
  ) then
    raise exception 'admin only' using errcode = '42501';
  end if;

  -- ログインの利用者数(作られた日ごとの件数だけ)
  begin
    select count(*) into users_total from auth.users;
    select coalesce(json_agg(json_build_object('day', d, 'n', n) order by d), '[]') into users_new from (
      select (created_at at time zone 'Asia/Tokyo')::date d, count(*) n from auth.users
      where created_at > now() - interval '14 days' group by 1
    ) x;
  exception when others then users_total := null; users_new := '[]';
  end;

  -- 毎時のお知らせの状態(cron が無い環境では空)
  begin
    health := public.app_health();
  exception when others then health := null;
  end;

  select json_build_object(
    'households', (select count(*) from public.households),
    'households_active7', (select count(distinct household_id) from public.items where updated_at > now() - interval '7 days'),
    'members', (select count(*) from public.household_members),
    'users', users_total,
    'users_new14', users_new,
    'items_food', (select count(*) from public.items where coalesce(kind, 'food') <> 'daily'),
    'items_daily', (select count(*) from public.items where kind = 'daily'),
    'items_new7', (select count(*) from public.items where created_at > now() - interval '7 days'),
    'items_new14', (select coalesce(json_agg(json_build_object('day', d, 'n', n) order by d), '[]') from (
      select (created_at at time zone 'Asia/Tokyo')::date d, count(*) n from public.items
      where created_at > now() - interval '14 days' group by 1) x),
    'shopping_open', (select count(*) from public.shopping_items where not checked),
    'barcodes', (select count(*) from public.barcodes),
    'dict_codes', (select count(distinct code) from app_private.barcode_votes),
    'dict_listed', (select count(*) from (
      select code from app_private.barcode_votes v
      where v.cat <> 'd_med' and app_private.trusted_household(v.household_id)
      group by code, lower(regexp_replace(normalize(v.name, NFKC), '\s+', '', 'g'))
      having count(distinct household_id) >= 2) x),
    'dict_entries', (select count(*) from public.dict_entries),
    'contributors', (select count(*) from app_private.dict_contributors where active),
    'push_subs', (select count(*) from public.push_subscriptions where enabled),
    'push_sent_today', (select count(*) from public.push_subscriptions where enabled and last_sent = (now() at time zone 'Asia/Tokyo')::date),
    'jan_found', (select count(*) from app_private.jan_cache c where c.found),
    'jan_not_found', (select count(*) from app_private.jan_cache c where not c.found),
    'jan_calls24', (select count(*) from app_private.jan_calls where at > now() - interval '24 hours'),
    'health', health,
    'now', now()
  ) into res;
  return res;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
