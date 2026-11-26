-- =========================================================
-- 招待コードを「読みやすく・推測されにくい」形式に変更
-- 例:K7QM2XPA9HTW(画面では K7QM-2XPA-9HTW と表示)
-- 使う文字:紛らわしい 0 O 1 I を除いた英大文字+数字 32種類 × 12文字(約60ビット)
-- =========================================================

create or replace function public.new_invite_code() returns text
language plpgsql volatile as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; -- 0 O 1 I を除く32文字
  b bytea := decode(replace(gen_random_uuid()::text, '-', ''), 'hex'); -- 安全な乱数
  idx int[] := array[0,1,2,3,4,5,7,9,10,11,12,13];                      -- 固定ビットを含む 6,8 番目は使わない
  code text := '';
  i int;
begin
  foreach i in array idx loop
    code := code || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return code;
end; $$;

-- 入力のゆれをなくす(小文字→大文字、ハイフンや空白を除く、リンクごと貼ってもOK)
create or replace function public.normalize_invite(p text) returns text
language sql immutable as $$
  select upper(regexp_replace(regexp_replace(coalesce(p, ''), '^.*invite=', ''), '[^A-Za-z0-9]', '', 'g'));
$$;

alter table public.households alter column invite_code set default public.new_invite_code();

-- 既存の世帯のコードを新しい形式に作り直す
update public.households set invite_code = public.new_invite_code()
  where invite_code !~ '^[A-Z2-9]{12}$';

create or replace function public.join_household(p_code text, p_display_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  select id into hid from public.households where invite_code = public.normalize_invite(p_code);
  if hid is null then raise exception 'invalid invite code'; end if;
  insert into public.household_members(household_id, user_id, display_name)
    values (hid, auth.uid(), coalesce(p_display_name, ''))
    on conflict (household_id, user_id) do nothing;
  return hid;
end; $$;

create or replace function public.regenerate_invite(p_household uuid)
returns text language plpgsql security definer set search_path = public as $$
declare code text;
begin
  if not public.is_member(p_household) then raise exception 'forbidden'; end if;
  code := public.new_invite_code();
  update public.households set invite_code = code where id = p_household;
  return code;
end; $$;

grant execute on function public.join_household(text, text) to authenticated;
grant execute on function public.regenerate_invite(uuid)    to authenticated;
