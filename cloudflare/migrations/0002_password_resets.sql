-- パスワードの再設定(メールで送るリンク)
-- ・リンクの合言葉そのものは保存しない(SHA-256 だけ)
-- ・30分で使えなくなる。1回使ったら消す
create table if not exists password_resets (
  id         text primary key,                 -- 合言葉の SHA-256
  user_id    text not null references users(id) on delete cascade,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at text not null
);
create index if not exists password_resets_user on password_resets(user_id);
