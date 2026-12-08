-- Supabase の中身を1つの JSON にまとめて取り出す(Cloudflare D1 に移すため)
-- Supabase の SQL Editor か Management API で実行する。読むだけで、何も変えない
-- ・パスワードは暗号化された形(bcrypt)のまま。2段階認証の登録は移さない(移したあと登録しなおす)
select json_build_object(
  'exported_at', now(),
  'users', (select coalesce(json_agg(json_build_object(
      'id', u.id, 'email', lower(u.email), 'password_hash', u.encrypted_password,
      'display_name', coalesce(u.raw_user_meta_data->>'display_name', ''),
      'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at)), '[]')
    from auth.users u where u.email is not null and u.deleted_at is null),
  'households',         (select coalesce(json_agg(t), '[]') from public.households t),
  'household_members',  (select coalesce(json_agg(t), '[]') from public.household_members t),
  'items',              (select coalesce(json_agg(t), '[]') from public.items t),
  'barcodes',           (select coalesce(json_agg(t), '[]') from public.barcodes t),
  'household_recipes',  (select coalesce(json_agg(t), '[]') from public.household_recipes t),
  'shopping_items',     (select coalesce(json_agg(t), '[]') from public.shopping_items t),
  'push_subscriptions', (select coalesce(json_agg(t), '[]') from public.push_subscriptions t),
  'cook_logs',          (select coalesce(json_agg(t), '[]') from public.cook_logs t),
  'dict_entries',       (select coalesce(json_agg(t), '[]') from public.dict_entries t),
  'app_config',         (select coalesce(json_agg(t), '[]') from app_private.config t where t.key in ('vapid_private', 'vapid_public')),
  'barcode_votes',      (select coalesce(json_agg(t), '[]') from app_private.barcode_votes t),
  'dict_contributors',  (select coalesce(json_agg(t), '[]') from app_private.dict_contributors t),
  'app_owner',          (select coalesce(json_agg(t), '[]') from app_private.app_owner t),
  'jan_cache',          (select coalesce(json_agg(t), '[]') from app_private.jan_cache t),
  'feature_days',       (select coalesce(json_agg(t), '[]') from app_private.feature_days t),
  'dict_overrides',     (select coalesce(json_agg(t), '[]') from app_private.dict_overrides t),
  'dict_admin_log',     (select coalesce(json_agg(t), '[]') from app_private.dict_admin_log t),
  'dict_reports',       (select coalesce(json_agg(t), '[]') from app_private.dict_reports t)
) as dump;
