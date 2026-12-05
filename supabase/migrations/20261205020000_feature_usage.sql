-- 機能ごとに「何家庭が使っているか」を数えるための記録
-- ・家庭ID・機能名・日付だけ(何を買ったか・何を作ったかなどの中身は残さない)
-- ・買い物リストは買ったら消えるので、使った日をここに残しておく
-- ・家庭が消えると一緒に消える
create table if not exists app_private.feature_days (
  household_id uuid not null references public.households(id) on delete cascade,
  feature      text not null check (feature in ('shopping','cook','daily','freeze')),
  day          date not null default (now() at time zone 'Asia/Tokyo')::date,
  primary key (household_id, feature, day)
);
revoke all on app_private.feature_days from public, anon, authenticated;

create or replace function app_private.note_feature() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f text;
begin
  if tg_table_name = 'shopping_items' then f := 'shopping';
  elsif tg_table_name = 'cook_logs' then f := 'cook';
  elsif tg_table_name = 'items' then
    if new.frozen_at is not null and (tg_op = 'INSERT' or old.frozen_at is distinct from new.frozen_at) then
      insert into app_private.feature_days (household_id, feature) values (new.household_id, 'freeze') on conflict do nothing;
    end if;
    if tg_op = 'INSERT' and new.kind = 'daily' then f := 'daily'; end if;
  end if;
  if f is not null then
    insert into app_private.feature_days (household_id, feature) values (new.household_id, f) on conflict do nothing;
  end if;
  return null;
exception when others then return null;   -- 数え損ねても本来の保存は止めない
end $$;
revoke all on function app_private.note_feature() from public, anon, authenticated;

drop trigger if exists note_feature on public.shopping_items;
create trigger note_feature after insert on public.shopping_items for each row execute function app_private.note_feature();
drop trigger if exists note_feature on public.cook_logs;
create trigger note_feature after insert on public.cook_logs for each row execute function app_private.note_feature();
drop trigger if exists note_feature on public.items;
create trigger note_feature after insert or update of frozen_at on public.items for each row execute function app_private.note_feature();

-- これまでの分(残っている記録から)
insert into app_private.feature_days (household_id, feature, day)
select household_id, 'shopping', (created_at at time zone 'Asia/Tokyo')::date from public.shopping_items
union select household_id, 'cook', (created_at at time zone 'Asia/Tokyo')::date from public.cook_logs
union select household_id, 'daily', (created_at at time zone 'Asia/Tokyo')::date from public.items where kind = 'daily'
union select household_id, 'freeze', frozen_at from public.items where frozen_at is not null
on conflict do nothing;

-- まとめに「機能ごとの利用家庭数」を追加
create or replace function public.admin_stats() returns json
language plpgsql stable security definer set search_path = '' as $$
declare
  res json; health json; users_total int; users_new json;
begin
  if not app_private.is_app_owner() then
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
    'households_using', (select count(distinct household_id) from public.items),
    'push_households', (select count(distinct household_id) from public.push_subscriptions where enabled),
    'features30', (select coalesce(json_object_agg(feature, n), '{}') from (
      select f.feature, count(distinct f.household_id) n from app_private.feature_days f
      where f.day > (now() at time zone 'Asia/Tokyo')::date - 30 group by f.feature) x),
    'health', health,
    'now', now()
  ) into res;
  return res;
end $$;
revoke all on function public.admin_stats() from public, anon;
grant execute on function public.admin_stats() to authenticated;
