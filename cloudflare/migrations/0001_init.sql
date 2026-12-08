-- =========================================================
-- かいおき:Cloudflare D1(SQLite)のデータベース
-- Supabase(Postgres)の最終の形をそのまま移したもの。
-- ・uuid → 文字列、日時 → ISO 8601 の文字列(UTC)、日付 → 'YYYY-MM-DD'
-- ・jsonb / 配列 → JSON の文字列、true/false → 1/0
-- ・「他の家のデータは見えない」決まり(RLS)は、サーバーのプログラム(cloudflare/server)で守る
-- =========================================================

-- ---------- ログイン ----------
create table if not exists users (
  id              text primary key,
  email           text not null unique collate nocase,
  password_hash   text not null,               -- pbkdf2$... (新) / $2a$... (Supabase から移した bcrypt。ログイン時に作り直す)
  display_name    text not null default '',
  created_at      text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  last_sign_in_at text
);

create table if not exists sessions (
  id          text primary key,                -- トークンの SHA-256(トークンそのものは保存しない)
  user_id     text not null references users(id) on delete cascade,
  aal         text not null default 'aal1' check (aal in ('aal1','aal2')),
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at  text not null,
  last_seen   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists sessions_user on sessions(user_id);

-- 2段階認証(認証アプリの6桁コード)
create table if not exists mfa_factors (
  id            text primary key,
  user_id       text not null references users(id) on delete cascade,
  secret        text not null,                 -- base32
  friendly_name text,
  status        text not null default 'unverified' check (status in ('unverified','verified')),
  last_step     integer,                       -- 同じコードを2回使えないように
  created_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists mfa_factors_user on mfa_factors(user_id);

-- ログインの失敗(短い時間に何度も試されたら止める)
create table if not exists auth_attempts (
  k  text not null,                            -- 'login:メール' / 'mfa:ユーザーID' など
  at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists auth_attempts_k on auth_attempts(k, at);

-- ---------- 世帯(家) ----------
create table if not exists households (
  id              text primary key,
  name            text not null default 'わが家',
  invite_code     text not null unique,
  categories      text not null default '[{"id":"veg","name":"野菜・果物","icon":"🥬"},{"id":"meat","name":"肉・魚","icon":"🍖"},{"id":"dairy","name":"乳製品・卵","icon":"🥚"},{"id":"season","name":"調味料","icon":"🧂"},{"id":"staple","name":"主食・麺","icon":"🍚"},{"id":"frozen","name":"冷凍食品","icon":"❄️"},{"id":"processed","name":"加工品・缶詰","icon":"🥫"},{"id":"snack","name":"お菓子","icon":"🍪"},{"id":"drink","name":"飲み物","icon":"🥤"},{"id":"other","name":"その他","icon":"📦"}]',
  check_intervals text not null default '{"fridge":10,"freezer":10,"vege":7,"room":30}',
  check_log       text not null default '{}',
  places          text not null default '[]',
  rev             integer not null default 0,  -- 家族の変更の番号(変わったらアプリが読み直す)
  created_at      text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

create table if not exists household_members (
  household_id text not null references households(id) on delete cascade,
  user_id      text not null references users(id) on delete cascade,
  display_name text not null default '',
  role         text not null default 'member' check (role in ('owner','member')),
  joined_at    text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  primary key (household_id, user_id)
);
create index if not exists household_members_user on household_members(user_id);

-- ---------- 食品・日用品 ----------
create table if not exists items (
  id           text primary key,
  household_id text not null references households(id) on delete cascade,
  name         text not null,
  cat          text not null default 'other',
  store        text not null default 'fridge' check (store in ('fridge','vege','freezer','room')),
  type         text not null default 'shomi' check (type in ('shomi','shohi','bought','none')),
  date         text not null default (date('now')),
  est          integer,
  qty          real not null default 1 check (qty >= 0),
  unit         text not null default '個',
  memo         text not null default '',
  opened       integer not null default 0,
  opened_at    text,
  code         text,
  created_by   text references users(id) on delete set null,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  frozen_at    text,
  frozen_days  integer,
  thawed_at    text,
  checked_at   text,
  low_at       text,
  kind         text not null default 'food' check (kind in ('food','daily')),
  place        text,
  due          text,
  pack_size    integer check (pack_size is null or pack_size between 2 and 1000),
  pack_unit    text check (pack_unit is null or length(pack_unit) between 1 and 10),
  low_qty      real check (low_qty is null or low_qty >= 0)
);
create index if not exists items_household_idx on items(household_id);

-- ---------- バーコードの記憶(家庭ごと) ----------
create table if not exists barcodes (
  household_id text not null references households(id) on delete cascade,
  code         text not null,
  name         text not null,
  cat          text not null default 'other',
  store        text not null default 'fridge',
  type         text not null default 'shomi',
  unit         text not null default '個',
  est          integer,
  updated_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  kind         text not null default 'food',
  place        text,
  pack_size    integer check (pack_size is null or pack_size between 2 and 1000),
  pack_unit    text check (pack_unit is null or length(pack_unit) between 1 and 10),
  low_qty      real check (low_qty is null or low_qty >= 0),
  primary key (household_id, code)
);

-- ---------- わが家のレシピ ----------
create table if not exists household_recipes (
  id           text primary key,
  household_id text not null references households(id) on delete cascade,
  name         text not null,
  emoji        text not null default '🍳',
  need         text not null default '[]',
  opt          text not null default '[]',
  memo         text not null default '',
  created_by   text references users(id) on delete set null,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists household_recipes_household_idx on household_recipes(household_id);

-- ---------- 買い物リスト ----------
create table if not exists shopping_items (
  id           text primary key,
  household_id text not null references households(id) on delete cascade,
  name         text not null,
  cat          text not null default 'other',
  note         text not null default '',
  checked      integer not null default 0,
  source       text not null default 'manual' check (source in ('manual','low','used','recipe')),
  source_note  text not null default '',
  item_id      text references items(id) on delete set null,
  created_by   text references users(id) on delete set null,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists shopping_items_household_idx on shopping_items(household_id);
create unique index if not exists shopping_items_low_unique on shopping_items(item_id) where source = 'low';

-- ---------- お知らせの登録(スマホごと) ----------
create table if not exists push_subscriptions (
  id           text primary key,
  user_id      text not null references users(id) on delete cascade,
  household_id text not null references households(id) on delete cascade,
  endpoint     text not null unique,
  p256dh       text not null,
  auth         text not null,
  hour         integer not null default 7 check (hour between 0 and 23),
  enabled      integer not null default 1,
  last_sent    text,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  device       text
);
create index if not exists push_subscriptions_hour_idx on push_subscriptions(hour) where enabled = 1;
create index if not exists push_subscriptions_user on push_subscriptions(user_id);

-- ---------- 「作った!」の記録 ----------
create table if not exists cook_logs (
  id           text primary key,
  household_id text not null references households(id) on delete cascade,
  recipe       text not null,
  amounts      text not null default '{}',
  created_by   text references users(id) on delete set null,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists cook_logs_recipe_idx on cook_logs(household_id, recipe, created_at);

-- ---------- 辞書づくり(/touroku)の登録 ----------
create table if not exists dict_entries (
  household_id text not null references households(id) on delete cascade,
  code         text not null check (length(code) between 8 and 14 and code not glob '*[^0-9]*'),
  name         text not null check (length(trim(name)) between 1 and 60),
  kind         text not null default 'food' check (kind in ('food','daily')),
  cat          text not null default 'other',
  store        text not null default 'room',
  type         text not null default 'shomi',
  unit         text not null default '個',
  created_by   text references users(id) on delete set null,
  updated_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  pack_size    integer check (pack_size is null or pack_size between 2 and 1000),
  pack_unit    text check (pack_unit is null or length(pack_unit) between 1 and 10),
  primary key (household_id, code)
);

-- =========================================================
-- ここから下はアプリから直接は読めない(サーバーのプログラムだけが使う)
-- =========================================================

-- 設定(お知らせの鍵など)
create table if not exists app_config (key text primary key, value text not null);

-- みんなの辞書の票(家庭のバーコード記憶・辞書づくりの登録から自動で作る)
create table if not exists barcode_votes (
  code         text not null,
  household_id text not null references households(id) on delete cascade,
  source       text not null default 'home',   -- home / dict
  name         text not null,
  nkey         text not null,                  -- 名前を比べるための形(全角半角・大小・空白をそろえる)
  kind         text not null default 'food',
  cat          text not null default 'other',
  store        text not null default 'fridge',
  type         text not null default 'shomi',
  unit         text not null default '個',
  est          integer,
  pack_size    integer,
  pack_unit    text,
  created_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  primary key (code, household_id, source)
);
create index if not exists barcode_votes_code on barcode_votes(code);
create index if not exists barcode_votes_household on barcode_votes(household_id);

-- 辞書の協力者(招待制)
create table if not exists dict_contributors (
  user_id     text primary key references users(id) on delete cascade,
  invite_code text not null unique,
  invited_by  text references users(id) on delete set null,
  is_admin    integer not null default 0,
  active      integer not null default 1,
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

-- アプリの持ち主(管理者用ページを見られる人。1行だけ)
create table if not exists app_owner (
  id      integer primary key check (id = 1),
  user_id text not null references users(id) on delete cascade
);

-- 商品情報APIの結果の保存・呼び出し回数
create table if not exists jan_cache (
  code         text primary key,
  found        integer not null,
  display_name text,
  name         text,
  maker        text,
  genre        text,
  fetched_at   text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create table if not exists jan_calls (
  user_id text not null,
  at      text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create index if not exists jan_calls_user_at on jan_calls(user_id, at);
create table if not exists jan_selftest (
  id         integer primary key check (id = 1),
  ok         integer,
  info       text,
  checked_at text
);
insert or ignore into jan_selftest (id) values (1);

-- 機能ごとの利用(家庭ID・機能名・日付だけ)
create table if not exists feature_days (
  household_id text not null references households(id) on delete cascade,
  feature      text not null check (feature in ('shopping','cook','daily','freeze')),
  day          text not null,
  primary key (household_id, feature, day)
);
create trigger if not exists note_shopping after insert on shopping_items begin
  insert or ignore into feature_days (household_id, feature, day) values (new.household_id, 'shopping', date('now', '+9 hours'));
end;
create trigger if not exists note_cook after insert on cook_logs begin
  insert or ignore into feature_days (household_id, feature, day) values (new.household_id, 'cook', date('now', '+9 hours'));
end;
create trigger if not exists note_daily after insert on items when new.kind = 'daily' begin
  insert or ignore into feature_days (household_id, feature, day) values (new.household_id, 'daily', date('now', '+9 hours'));
end;
create trigger if not exists note_freeze_ins after insert on items when new.frozen_at is not null begin
  insert or ignore into feature_days (household_id, feature, day) values (new.household_id, 'freeze', date('now', '+9 hours'));
end;
create trigger if not exists note_freeze_upd after update of frozen_at on items
  when new.frozen_at is not null and (old.frozen_at is null or old.frozen_at <> new.frozen_at) begin
  insert or ignore into feature_days (household_id, feature, day) values (new.household_id, 'freeze', date('now', '+9 hours'));
end;

-- 管理者が直した辞書の中身と、その履歴
create table if not exists dict_overrides (
  code       text primary key,
  name       text,
  kind       text,
  cat        text,
  store      text,
  unit       text,
  hidden     integer not null default 0,
  updated_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
create table if not exists dict_admin_log (
  id     integer primary key autoincrement,
  at     text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  code   text not null,
  action text not null,
  before text,
  after  text
);

-- 協力者からの「直してほしい」
create table if not exists dict_reports (
  id          integer primary key autoincrement,
  code        text not null,
  reporter    text not null references users(id) on delete cascade,
  shown_name  text,
  suggest     text not null check (length(suggest) between 1 and 60),
  note        text check (note is null or length(note) <= 200),
  status      text not null default 'open' check (status in ('open','done','dismissed')),
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at text
);
create unique index if not exists dict_reports_one_open on dict_reports(code, reporter) where status = 'open';
