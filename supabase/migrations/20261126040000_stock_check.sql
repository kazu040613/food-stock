-- ストック確認モード
-- 食品ごとの「最後に確認した日」
alter table public.items add column if not exists checked_at date;

-- 世帯ごとの「場所別の確認の間隔(日)」と「場所別の最後に確認した日」
alter table public.households add column if not exists check_intervals jsonb not null
  default '{"fridge":10,"freezer":10,"vege":7,"room":30}'::jsonb;
alter table public.households add column if not exists check_log jsonb not null default '{}'::jsonb;
