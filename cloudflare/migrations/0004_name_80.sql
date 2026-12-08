-- 商品の名前を 60文字まで → 80文字まで に広げる
-- (SQLite は check のきまりを後から変えられないので、表を作り直して中身を移す)
pragma defer_foreign_keys = on;

create table dict_entries_new (
  household_id text not null references households(id) on delete cascade,
  code         text not null check (length(code) between 8 and 14 and code not glob '*[^0-9]*'),
  name         text not null check (length(trim(name)) between 1 and 80),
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
insert into dict_entries_new (household_id, code, name, kind, cat, store, type, unit, created_by, updated_at, pack_size, pack_unit)
  select household_id, code, name, kind, cat, store, type, unit, created_by, updated_at, pack_size, pack_unit from dict_entries;
drop table dict_entries;
alter table dict_entries_new rename to dict_entries;

create table dict_reports_new (
  id          integer primary key autoincrement,
  code        text not null,
  reporter    text not null references users(id) on delete cascade,
  shown_name  text,
  suggest     text not null check (length(suggest) between 1 and 80),
  note        text check (note is null or length(note) <= 200),
  status      text not null default 'open' check (status in ('open','done','dismissed')),
  created_at  text not null default (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  resolved_at text
);
insert into dict_reports_new (id, code, reporter, shown_name, suggest, note, status, created_at, resolved_at)
  select id, code, reporter, shown_name, suggest, note, status, created_at, resolved_at from dict_reports;
drop table dict_reports;
alter table dict_reports_new rename to dict_reports;
create unique index if not exists dict_reports_one_open on dict_reports(code, reporter) where status = 'open';
