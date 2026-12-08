-- 登録時のメール確認
-- ・email_verified_at が空の人は、メールのリンクを開くまでログインできない
-- ・前からいる人は確認済みにする
alter table users add column email_verified_at text;
update users set email_verified_at = created_at where email_verified_at is null;

-- 確認メールのリンク(合言葉そのものは保存しない。24時間で使えなくなる)
create table if not exists email_confirmations (
  id         text primary key,                 -- 合言葉の SHA-256
  user_id    text not null references users(id) on delete cascade,
  created_at text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  expires_at text not null
);
create index if not exists email_confirmations_user on email_confirmations(user_id);
