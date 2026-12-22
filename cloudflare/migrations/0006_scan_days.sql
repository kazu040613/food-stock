-- バーコードを読み取って名前が出た割合(1日ごとの件数だけ。誰が・何を読み取ったかは残さない)
create table if not exists scan_days (
  day    text not null,
  result text not null check (result in ('dict','api','none')),
  n      integer not null default 0,
  primary key (day, result)
);
