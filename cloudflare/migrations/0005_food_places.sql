-- 食品の「常温」の置き場所(パントリー・食器棚など)。日用品の置き場所(places)とは別の一覧
alter table households add column food_places text not null default '[]';
