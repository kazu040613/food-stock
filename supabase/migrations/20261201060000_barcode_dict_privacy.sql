-- バーコード辞書のプライバシー強化
-- ・2家庭以上が同じ名前を付けた商品だけ返す(1家庭だけの登録は他人に出ない)
--   名前は全角/半角・大文字/小文字・空白の違いをそろえて比べる
-- ・薬(d_med)は辞書に入れない
-- ・何家庭が登録しているかは返さない

delete from app_private.barcode_votes where cat = 'd_med';

create or replace function app_private.barcode_vote() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    delete from app_private.barcode_votes where code = old.code and household_id = old.household_id;
    return old;
  end if;
  -- 形式に合わないもの(手入力の番号など)や薬は辞書に入れない
  if new.code !~ '^[0-9]{8,14}$' or char_length(btrim(new.name)) not between 1 and 60 or new.cat = 'd_med' then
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

drop function if exists public.barcode_lookup(text);
create function public.barcode_lookup(p_code text)
returns table (name text, kind text, cat text, store text, type text, unit text, est int)
language sql stable security definer set search_path = '' as $$
  with v as (
    select *, lower(regexp_replace(normalize(name, NFKC), '\s+', '', 'g')) as key
    from app_private.barcode_votes
    where auth.uid() is not null and code = p_code and cat <> 'd_med'
  ), best as (
    select v.key, count(*) as n, max(v.updated_at) as last
    from v group by v.key
    having count(*) >= 2          -- 2家庭以上が同じ名前
    order by n desc, last desc
    limit 1
  )
  select normalize(v.name, NFKC), v.kind, v.cat, v.store, v.type, v.unit, v.est
  from v join best on best.key = v.key
  order by v.updated_at desc
  limit 1
$$;
revoke all on function public.barcode_lookup(text) from public;
grant execute on function public.barcode_lookup(text) to authenticated;
