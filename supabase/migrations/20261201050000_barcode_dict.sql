-- みんなで育てるバーコード辞書
-- 各家庭が登録した「バーコード → 商品名」を1家庭1票として集め、
-- 初めての商品を読み取ったときに、いちばん票の多い名前を候補として返す。
-- 共有するのは番号と商品名など商品の情報だけ。どの家庭が登録したか・在庫・置き場所は返さない。

create table if not exists app_private.barcode_votes (
  code         text not null check (code ~ '^[0-9]{8,14}$'),
  household_id uuid not null references public.households(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  kind         text not null default 'food',
  cat          text not null default 'other',
  store        text not null default 'fridge',
  type         text not null default 'shomi',
  unit         text not null default '個',
  est          int,
  updated_at   timestamptz not null default now(),
  primary key (code, household_id)
);
create index if not exists barcode_votes_code on app_private.barcode_votes (code);

-- 家庭のバーコード登録 → 自動で1票(名前を直したら票も直る、消したら票も消える)
create or replace function app_private.barcode_vote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from app_private.barcode_votes where code = old.code and household_id = old.household_id;
    return old;
  end if;
  -- 形式に合わないもの(手入力の番号など)は辞書に入れない
  if new.code !~ '^[0-9]{8,14}$' or char_length(btrim(new.name)) not between 1 and 60 then
    delete from app_private.barcode_votes where code = new.code and household_id = new.household_id;
    return new;
  end if;
  insert into app_private.barcode_votes as v (code, household_id, name, kind, cat, store, type, unit, est, updated_at)
  values (new.code, new.household_id, btrim(new.name), coalesce(new.kind, 'food'), new.cat, new.store, new.type, new.unit, new.est, now())
  on conflict (code, household_id) do update set
    name = excluded.name, kind = excluded.kind, cat = excluded.cat, store = excluded.store,
    type = excluded.type, unit = excluded.unit, est = excluded.est, updated_at = now();
  return new;
end $$;
revoke all on function app_private.barcode_vote() from public;

drop trigger if exists barcode_vote on public.barcodes;
create trigger barcode_vote after insert or update or delete on public.barcodes
  for each row execute function app_private.barcode_vote();

-- 今までに登録したバーコードで辞書を育て始める
insert into app_private.barcode_votes (code, household_id, name, kind, cat, store, type, unit, est, updated_at)
select code, household_id, btrim(name), coalesce(kind, 'food'), cat, store, type, unit, est, updated_at
from public.barcodes
where code ~ '^[0-9]{8,14}$' and char_length(btrim(name)) between 1 and 60
on conflict (code, household_id) do nothing;

-- 辞書をひく:いちばん多くの家庭が付けた名前(同数なら新しい方)
create or replace function public.barcode_lookup(p_code text)
returns table (name text, kind text, cat text, store text, type text, unit text, est int, households int)
language sql stable security definer set search_path = '' as $$
  with v as (
    select * from app_private.barcode_votes
    where auth.uid() is not null and code = p_code
  ), best as (
    select v.name, count(*)::int as n, max(v.updated_at) as last
    from v group by v.name
    order by n desc, last desc
    limit 1
  )
  select v.name, v.kind, v.cat, v.store, v.type, v.unit, v.est,
         (select count(*)::int from v) as households
  from v join best on best.name = v.name
  order by v.updated_at desc
  limit 1
$$;
revoke all on function public.barcode_lookup(text) from public;
grant execute on function public.barcode_lookup(text) to authenticated;
