-- アカウント削除(利用者が自分で実行)
-- ・自分しかいない家庭 → 家庭ごと削除(在庫・買い物・レシピ・バーコード・辞書づくり・票もすべて消える)
-- ・家族が残る家庭 → 自分だけ抜ける。自分が作成者なら、いちばん古いメンバーに引き継ぐ
-- ・最後にログイン情報(auth.users)を削除。通知の登録・協力者の情報は連動して消える

create or replace function public.delete_my_account() returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  h record;
  heir uuid;
begin
  if me is null then raise exception 'not signed in'; end if;

  for h in select household_id, role from public.household_members where user_id = me loop
    if not exists (select 1 from public.household_members where household_id = h.household_id and user_id <> me) then
      delete from public.households where id = h.household_id;
    else
      if h.role = 'owner' then
        select user_id into heir from public.household_members
        where household_id = h.household_id and user_id <> me
        order by joined_at limit 1;
        update public.household_members set role = 'owner' where household_id = h.household_id and user_id = heir;
      end if;
      delete from public.household_members where household_id = h.household_id and user_id = me;
    end if;
  end loop;

  delete from auth.users where id = me;
end $$;

revoke all on function public.delete_my_account() from public;
grant execute on function public.delete_my_account() to authenticated;
