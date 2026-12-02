-- 箱・パック買い(入数)と、「残り◯個で買い物リストへ」
-- items:qty は中身の数(例:カイロ60個)。pack_size = 1箱の入数(30)、pack_unit = 箱・パックなど
-- low_qty = この数以下になったら自動で「残りわずか」にして買い物リストへ

alter table public.items add column if not exists pack_size int check (pack_size is null or pack_size between 2 and 1000);
alter table public.items add column if not exists pack_unit text check (pack_unit is null or char_length(pack_unit) between 1 and 10);
alter table public.items add column if not exists low_qty numeric check (low_qty is null or low_qty >= 0);

-- バーコードの記憶にも入数としきい値を覚える(次に箱を読んだら自動で入る)
alter table public.barcodes add column if not exists pack_size int check (pack_size is null or pack_size between 2 and 1000);
alter table public.barcodes add column if not exists pack_unit text check (pack_unit is null or char_length(pack_unit) between 1 and 10);
alter table public.barcodes add column if not exists low_qty numeric check (low_qty is null or low_qty >= 0);

alter table public.dict_entries add column if not exists pack_size int check (pack_size is null or pack_size between 2 and 1000);
alter table public.dict_entries add column if not exists pack_unit text check (pack_unit is null or char_length(pack_unit) between 1 and 10);

-- 辞書の票にも入数(しきい値は家庭ごとの好みなので共有しない)
alter table app_private.barcode_votes add column if not exists pack_size int;
alter table app_private.barcode_votes add column if not exists pack_unit text;

create or replace function app_private.barcode_vote() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  src text := coalesce(tg_argv[0], 'home');
  j jsonb;
begin
  if tg_op = 'DELETE' then
    delete from app_private.barcode_votes where code = old.code and household_id = old.household_id and source = src;
    return old;
  end if;
  if new.code !~ '^[0-9]{8,14}$' or char_length(btrim(new.name)) not between 1 and 60 or new.cat = 'd_med' then
    delete from app_private.barcode_votes where code = new.code and household_id = new.household_id and source = src;
    return new;
  end if;
  j := to_jsonb(new);
  insert into app_private.barcode_votes (code, household_id, source, name, kind, cat, store, type, unit, est, pack_size, pack_unit, updated_at)
  values (new.code, new.household_id, src, btrim(new.name), coalesce(new.kind, 'food'), new.cat, new.store, new.type, new.unit,
          case when src = 'home' then (j->>'est')::int end, (j->>'pack_size')::int, j->>'pack_unit', now())
  on conflict (code, household_id, source) do update set
    name = excluded.name, kind = excluded.kind, cat = excluded.cat, store = excluded.store,
    type = excluded.type, unit = excluded.unit, est = excluded.est,
    pack_size = excluded.pack_size, pack_unit = excluded.pack_unit, updated_at = now();
  return new;
end $$;
revoke all on function app_private.barcode_vote() from public;

-- 返す項目が増えるので作り直す
drop function if exists public.barcode_lookup(text);
create function public.barcode_lookup(p_code text)
returns table (name text, kind text, cat text, store text, type text, unit text, est int, pack_size int, pack_unit text)
language sql stable security definer set search_path = '' as $$
  with v as (
    select *, lower(regexp_replace(normalize(name, NFKC), '\s+', '', 'g')) as key
    from app_private.barcode_votes
    where auth.uid() is not null and code = p_code and cat <> 'd_med'
      and app_private.trusted_household(household_id)
  ), best as (
    select v.key, count(distinct v.household_id) as n, max(v.updated_at) as last
    from v group by v.key
    having count(distinct v.household_id) >= 2
    order by n desc, last desc
    limit 1
  )
  select normalize(v.name, NFKC), v.kind, v.cat, v.store, v.type, v.unit, v.est, v.pack_size, v.pack_unit
  from v join best on best.key = v.key
  order by v.updated_at desc
  limit 1
$$;
revoke all on function public.barcode_lookup(text) from public;
grant execute on function public.barcode_lookup(text) to authenticated;
