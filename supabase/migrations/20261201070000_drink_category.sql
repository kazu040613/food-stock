-- 「お菓子・飲料」を「お菓子」と「飲み物」に分ける
-- 名前を自分で変えていない家庭だけ「お菓子」に改名し、まだ無ければ「飲み物」をお菓子のあとに足す

update public.households h
set categories = (
  select jsonb_agg(
    case when c->>'id' = 'snack' and c->>'name' = 'お菓子・飲料'
         then jsonb_set(c, '{name}', '"お菓子"') else c end
    order by o)
  from jsonb_array_elements(h.categories) with ordinality as t(c, o)
)
where exists (select 1 from jsonb_array_elements(h.categories) c where c->>'id' = 'snack' and c->>'name' = 'お菓子・飲料');

update public.households h
set categories = (
  select jsonb_agg(x order by o, sub)
  from (
    select c as x, o, 0 as sub from jsonb_array_elements(h.categories) with ordinality as t(c, o)
    union all
    select '{"id":"drink","name":"飲み物","icon":"🥤"}'::jsonb, coalesce(
      (select o from jsonb_array_elements(h.categories) with ordinality as t(c, o) where c->>'id' = 'snack'),
      (select count(*) - 1 from jsonb_array_elements(h.categories))), 1
  ) s
)
where not exists (select 1 from jsonb_array_elements(h.categories) c where c->>'id' = 'drink');

alter table public.households alter column categories set default '[
  {"id":"veg","name":"野菜・果物","icon":"🥬"},
  {"id":"meat","name":"肉・魚","icon":"🍖"},
  {"id":"dairy","name":"乳製品・卵","icon":"🥚"},
  {"id":"season","name":"調味料","icon":"🧂"},
  {"id":"staple","name":"主食・麺","icon":"🍚"},
  {"id":"frozen","name":"冷凍食品","icon":"❄️"},
  {"id":"processed","name":"加工品・缶詰","icon":"🥫"},
  {"id":"snack","name":"お菓子","icon":"🍪"},
  {"id":"drink","name":"飲み物","icon":"🥤"},
  {"id":"other","name":"その他","icon":"📦"}
]'::jsonb;
