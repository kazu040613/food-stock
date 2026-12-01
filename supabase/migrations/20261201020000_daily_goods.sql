-- 日用品の管理
-- items.kind: 'food'(食品)か 'daily'(日用品)
-- items.place: 日用品の置き場所(家族で作った名前)
-- items.type に 'none'(期限なし)を追加
alter table public.items add column if not exists kind text not null default 'food';
alter table public.items drop constraint if exists items_kind_check;
alter table public.items add constraint items_kind_check check (kind in ('food','daily'));
alter table public.items add column if not exists place text;

alter table public.items drop constraint if exists items_type_check;
alter table public.items add constraint items_type_check check (type in ('shomi','shohi','bought','none'));

-- 世帯ごとの置き場所の一覧(例:["キッチン","洗面所"])
alter table public.households add column if not exists places jsonb not null default '[]'::jsonb;

-- バーコードも日用品として覚える
alter table public.barcodes add column if not exists kind text not null default 'food';
alter table public.barcodes add column if not exists place text;
