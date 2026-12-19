import { anyOf, ICE_BRANDS, DAIRY_BRANDS, DRINK_BRANDS, FROZEN_BRANDS, PROCESSED_BRANDS, SEASON_BRANDS, SNACK_BRANDS, STAPLE_BRANDS } from "./brands";
import { FOODS, FREEZE_DAYS, FREEZE_TIP, RECIPES, type Food, type Recipe } from "./foods";
import { dailyCat, DAILY_CATS, guessDailyCat, isDailyCat } from "./daily";
import { CAT_ICON, dailyIcon, FOOD_ICON, iconSvg, RECIPE_ICON, STORE_ICON } from "./icons";
import type { Category, CookAction, Household, HouseRecipe, Item, Status, Store } from "./types";

export const S: Record<Store, string> = { fridge: "冷蔵", vege: "野菜室", freezer: "冷凍", room: "常温" };

/** 食品を「常温」から別の場所(冷蔵・冷凍など)に移すときは、常温の置き場所を消す */
export function leaveRoom<T extends { store?: Store; place?: string | null }>(it: { kind?: string; place?: string | null }, patch: T): T {
  if (it.kind === "daily" || !it.place || !patch.store || patch.store === "room") return patch;
  return { ...patch, place: null };
}
/** 食品の単位の候補(「自分で入力…」で好きな単位も使える) */
export const FOOD_UNITS = ["個", "本", "パック", "袋", "箱", "缶", "瓶", "枚", "玉", "丁", "束", "切れ", "尾", "g", "kg", "ml", "L"];
export const SI: Record<Store, string> = { fridge: "🧊", vege: "🥬", freezer: "❄️", room: "🧺" };
export const STORES: Store[] = ["fridge", "vege", "freezer", "room"];

/* ---------- 日付 ---------- */
export const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
export const fmt = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const addDays = (n: number, base?: string) => {
  const d = base ? new Date(base + "T00:00:00") : today();
  d.setDate(d.getDate() + n);
  return fmt(d);
};
export const diffDays = (date: string) =>
  Math.round((new Date(date + "T00:00:00").getTime() - today().getTime()) / 86400000);
const WD = "日月火水木金土";
export const md = (s: string) => {
  const d = new Date(s + "T00:00:00");
  return `${d.getMonth() + 1}/${d.getDate()}(${WD[d.getDay()]})`;
};

/* ---------- 食品データ ---------- */
const KEYS = FOODS.flatMap((f) => f.k.map((k) => ({ k, f }))).sort((a, b) => b.k.length - a.k.length);
/** 「うすしお味」「チーズ味」「のり塩」などの味の表記(素材の名前として扱わない) */
const FLAVOR_RE = /[^\s]*?(?<!噌)(味|風味|テイスト|フレーバー)(?=\s|$)|のり塩|うすしお|しお味|コンソメパンチ/g;
/** 名前から食品データ(保存方法など)を探す。お菓子・調味料など、素材とは別物の商品には素材のデータを使わない */
export function lookupFood(name: string): Food | null {
  if (!name) return null;
  const raw = KEYS.find((x) => name.includes(x.k))?.f ?? null;
  if (!raw) return null;
  const n = name.normalize("NFKC");
  const strong = strongCat(n);
  if (strong && raw.cat !== strong) {
    // 例:「じゃがりこ チーズ」→ お菓子(チーズではない)、「せんべい 塩味」→ お菓子(塩ではない)
    const rest = n.replace(FLAVOR_RE, " ").trim();
    const f2 = KEYS.find((x) => rest.includes(x.k))?.f ?? null;
    return f2 && f2.cat === strong ? f2 : null;
  }
  // 味の表記だけに素材名が入っている(例:「◯◯ チーズ味」)なら、それは素材ではない
  const rest = n.replace(FLAVOR_RE, " ").trim();
  if (rest !== n.trim()) return KEYS.find((x) => rest.includes(x.k))?.f ?? null;
  return raw;
}

/* ---------- 名前からカテゴリを推測(食品) ---------- */
// 上から順に調べる。先に当たったものが優先(例:「サバ缶」は肉・魚より加工品、「牛乳」は肉より乳製品)
// 素材の名前より先に見るルール(商品名・ブランド名・加工品の言い方)。上から順に優先
const STRONG_RULES: [string, RegExp][] = [
  ["staple", anyOf(STAPLE_BRANDS)],
  ["frozen", new RegExp(`${anyOf(FROZEN_BRANDS).source}|アイス(?!コーヒー|ティー|カフェ|ラテ|ココア|ミルク)|氷|^爽(\\s|$)`)],
  ["processed", new RegExp(`${anyOf(PROCESSED_BRANDS).source}|カレー.*(パウチ|温めるだけ)`)],
  ["snack", new RegExp(`${anyOf(SNACK_BRANDS).source}|クッキー|チョコ|グミ|チップス|スナック|せんべい|煎餅|ガム|キャンディ|キャンデー|飴|ビスケット|クラッカー|プリン|ゼリー|まんじゅう|饅頭|大福|ドーナツ|ケーキ|シュークリーム|エクレア|和菓子|お菓子|菓子`)],
  ["drink", new RegExp(`${anyOf(DRINK_BRANDS).source}|天然水|ミネラルウォーター|おいしい水|の水(?!煮)|ウォーター|お茶(?!漬)|緑茶|麦茶|ほうじ茶|烏龍茶|ウーロン茶|紅茶|玄米茶|ジャスミン茶|茶$|コーヒー|珈琲|カフェオレ|ラテ|ティー|ジュース|サイダー|コーラ|ソーダ|炭酸|スポーツドリンク|ドリンク|飲料|乳酸菌|豆乳|ココア|ビール|発泡酒|ワイン(?!ビネガー)|日本酒|焼酎|チューハイ|サワー(?!クリーム)|ハイボール|梅酒`)],
  // ルー・〇〇の素・ソース類(「トマトのハヤシライスソース」が野菜にならないように)
  ["season", new RegExp(`${anyOf(SEASON_BRANDS).source}|ルー(?!ベ|ツ)`)],
  ["dairy", anyOf(DAIRY_BRANDS)],
];
// 素材の名前で決まらなかったときのルール
const NORMAL_RULES: [string, RegExp][] = [
  ["season", /醤油|しょうゆ|味噌|みそ|みりん|味醂|ソース|ケチャップ|マヨ|ドレッシング|だし|出汁|コンソメ|ブイヨン|鶏ガラ|ポン酢|ぽん酢|めんつゆ|つゆ|たれ|タレ|ジャム|はちみつ|蜂蜜|わさび|からし|チューブ|こしょう|胡椒|スパイス|カレー粉|砂糖|食塩|^塩|[^ご]塩$|酢$|お酢|油$|オイル|ごま油|サラダ油|オリーブ|調味/],
  ["dairy", /牛乳|ミルク|ヨーグルト|チーズ|バター|生クリーム|クリーム|ホイップ|卵|たまご|玉子/],
  ["processed", /缶|缶詰|ツナ|レトルト|カレー|シチュー|ハム|ソーセージ|ウインナー|ベーコン|豆腐|納豆|油揚げ|厚揚げ|ちくわ|かまぼこ|はんぺん|練り物|のり|海苔|ふりかけ|スープ|味噌汁|みそ汁|インスタント|漬物|キムチ|佃煮/],
  ["staple", /米|ごはん|ご飯|うどん|そば|蕎麦|ラーメン|麺|パスタ|スパゲッティ|マカロニ|パン|シリアル|グラノーラ|オートミール|餅|もち|小麦粉|ホットケーキ|そうめん|焼きそば|焼そば|ヌードル|カップ麺|どん兵衛|赤いきつね|緑のたぬき/],
  ["meat", /肉|豚|牛|鶏|ひき|ミンチ|魚|鮭|さけ|サーモン|サバ|さば|鯖|まぐろ|マグロ|ぶり|あじ|いわし|刺身|えび|エビ|海老|いか|イカ|たこ|タコ|貝|しらす|明太子|たらこ/],
  ["veg", /野菜|サラダ|フルーツ|果物|きのこ|キノコ|いちご|苺|ブルーベリー|ぶどう|ブドウ|葡萄|シャインマスカット|みかん|蜜柑|オレンジ|グレープフルーツ|レモン|梨|桃|もも$|メロン|スイカ|すいか|キウイ|パイナップル|マンゴー|柿$|さくらんぼ|アボカド/],
];
const CAT_RULES: [string, RegExp][] = [...STRONG_RULES, ...NORMAL_RULES];
/** ルー・〇〇の素・レトルトなど(以前の分類を直す対象) */
export const MADE_NAME_RE = new RegExp(`${STRONG_RULES[2][1].source}|${STRONG_RULES[5][1].source}`);
/** アイス(期限の表示がない)か */
const ICE_RE = new RegExp(`${anyOf(ICE_BRANDS).source}|アイス(?!コーヒー|ティー|カフェ|ラテ|ココア|ミルク)|^爽(\\s|$)`);
export const isIce = (name: string) => ICE_RE.test(name.normalize("NFKC"));
/** 素材名より先に決まるカテゴリ(冷凍・まぎらわしい加工品・お菓子・飲み物・ルーやソース) */
export function strongCat(n: string): string | null {
  return STRONG_RULES.find(([, re]) => re.test(n))?.[0] ?? null;
}
/** 食品名(と単位)からカテゴリを推測。わからなければ null */
export const guessFoodCat = (name: string, unit = ""): string | null => {
  const n = name.normalize("NFKC").trim();
  if (!n) return null;
  const strong = strongCat(n);   // 冷凍・まぎらわしい加工品・お菓子・飲み物・ルーやソースは最優先
  if (strong) return strong;
  const food = lookupFood(n);
  if (food) return food.cat;
  const hit = CAT_RULES.find(([, re]) => re.test(n))?.[0];
  if (hit) return hit;
  // 容量(500ml・2Lなど)が書いてあれば飲み物
  if (/\d+(\.\d+)?\s*(ml|l|ℓ|cc)(?![a-z])/i.test(n) || /^(ml|l)$/i.test(unit)) return "drink";
  return null;
};
/** カテゴリごとの、ふつうの保存場所 */
export const CAT_STORE: Record<string, Store> = { veg: "vege", meat: "fridge", dairy: "fridge", season: "room", staple: "room", frozen: "freezer", processed: "room", snack: "room", drink: "room", other: "fridge" };
/** その家のカテゴリにあれば使う(消されていたら「その他」) */
export const pickCat = (id: string | null | undefined, cats: { id: string }[]) => (id && cats.some((c) => c.id === id) ? id : "other");

export const canon = (name: string) => lookupFood(name)?.k[0] ?? name;
export const catOf = (cats: Category[], id: string): Category =>
  isDailyCat(id) ? dailyCat(id) : cats.find((c) => c.id === id) ?? { id: "other", name: "その他", icon: "📦" };
export const isDaily = (i: Pick<Item, "kind">) => i.kind === "daily";
/** アイコンのID(食品・日用品・分類から) */
/** 食品データがないときの、カテゴリごとの保存のコツ */
export const CAT_TIP: Record<string, string> = {
  snack: "直射日光・高温多湿を避けて常温で。開けたら袋の口を閉じて(クリップや密閉容器)、湿気る前に早めに。",
  season: "直射日光・高温を避けて保存。開けたら口をしっかり閉めて、表示に「要冷蔵」とあれば冷蔵庫へ。",
  processed: "開ける前は表示の保存方法で。開けたら別の容器に移して冷蔵し、早めに使い切る。",
  drink: "直射日光・高温を避けて保存。開けたら冷蔵して、なるべく早く(ペットボトルは口をつけたら当日中が目安)。",
  frozen: "−18℃以下で保存。一度とけた物は再冷凍しない。霜がついたら早めに食べる。",
  staple: "湿気・高温を避けて保存。お米は涼しい所か冷蔵庫の野菜室、パンは食べきれない分を冷凍。",
};
/** 加工した物のカテゴリ:名前に素材名が入っていても、その素材として扱わない(例:トマトのハヤシライスソース) */
const MADE_CATS = new Set(["season", "processed", "snack", "frozen"]);
/** その物の食品データ(カテゴリが食い違うときは使わない) */
export const foodOf = (name: string, cat = "") => {
  const f = lookupFood(name);
  return f && MADE_CATS.has(cat) && f.cat !== cat ? null : f;
};
export function iconIdOf(name: string, cat = "", kind?: string): string | undefined {
  if (kind === "daily" || isDailyCat(cat)) return dailyIcon(name) ?? CAT_ICON[cat] ?? "box";
  const f = foodOf(name, cat);
  if (f) return FOOD_ICON[f.k[0]];
  return dailyIcon(name) ?? CAT_ICON[cat];
}
const escH = (s: string) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** 食品・日用品のアイコン(HTML)。アイコンがない自分のカテゴリは、その絵文字 */
export const emojiOf = (i: Pick<Item, "name" | "cat" | "kind">, cats: Category[], size = 22) => {
  const id = iconIdOf(i.name, i.cat, i.kind);
  return id ? iconSvg(id, size) : escH(catOf(cats, i.cat).icon);
};
/** 名前だけからアイコン(HTML) */
export const nameIcon = (name: string, size = 22, cat = "other") => iconSvg(iconIdOf(name, cat) ?? "box", size);
/** 分類のアイコン(HTML) */
export const catIcon = (c: Category, size = 18) => (CAT_ICON[c.id] ? iconSvg(CAT_ICON[c.id], size) : escH(c.icon));
/** 保存場所のアイコン(HTML) */
export const storeIcon = (s: Store, size = 16) => iconSvg(STORE_ICON[s], size);
/** 料理のアイコン(HTML)。自分のレシピは選んだ絵文字 */
export const recipeIcon = (r: { n: string; e: string; custom?: boolean }, size = 30) =>
  !r.custom && RECIPE_ICON[r.n] ? iconSvg(RECIPE_ICON[r.n], size) : escH(r.e);
/** 期限を管理するか(日用品の「期限なし」は管理しない) */
export const hasDeadline = (i: Pick<Item, "type">) => i.type !== "none";

/* ---------- 冷凍 ---------- */
/** 冷凍の目安日数。0 は冷凍に向かない。データがない食品は 30日 */
export const freezeDays = (name: string): number => {
  const f = lookupFood(name);
  if (!f) return 30;
  return FREEZE_DAYS[f.k[0]] ?? 30;
};
export const freezeTip = (name: string) => { const f = lookupFood(name); return f ? FREEZE_TIP[f.k[0]] : undefined; };
/** 「冷凍した」を出せるか(もともと冷凍食品のものや、冷凍に向かないものは出さない) */
export const canFreeze = (i: Pick<Item, "name" | "store" | "frozen_at" | "cat">) =>
  !i.frozen_at && i.store !== "freezer" && i.cat !== "frozen" && freezeDays(i.name) > 0
  && !(MADE_CATS.has(i.cat) && !foodOf(i.name, i.cat)); // 「トマトの〜ソース」などは素材の冷凍の目安を使わない
export const isFrozen = (i: Pick<Item, "frozen_at" | "thawed_at">) => Boolean(i.frozen_at && !i.thawed_at);

/* ---------- 期限 ---------- */
/** 期限なし(アイスなど)の並び順用:いちばん後ろ */
const NO_DEADLINE = "9999-12-31";
export function deadline(i: Item): string {
  if (i.type === "none" && !i.frozen_at && !i.thawed_at) return NO_DEADLINE;
  if (i.thawed_at) return addDays(1, i.thawed_at); // 解凍したら翌日までに
  if (i.frozen_at) return addDays(i.frozen_days || freezeDays(i.name) || 30, i.frozen_at);
  let d = i.type === "bought" ? addDays(i.est || 7, i.date) : i.date;
  const f = lookupFood(i.name);
  if (i.opened && i.opened_at && f?.od) {
    const o = addDays(f.od, i.opened_at);
    if (o < d) d = o;
  }
  return d;
}
export function status(i: Item): Status {
  if (deadline(i) === NO_DEADLINE) return "ok";
  const d = diffDays(deadline(i));
  return d < 0 ? "expired" : d <= 3 ? "soon" : d <= 7 ? "week" : "ok";
}
export const isUrgent = (i: Item) => ["expired", "soon"].includes(status(i));
export const isHot = (i: Item) => ["expired", "soon", "week"].includes(status(i));
/** 一覧の右の表示:[大きい文字(そのまま読める言葉), 小さい文字(何の期限か)] */
export function badge(i: Item): [string, string] {
  if (deadline(i) === NO_DEADLINE) return ["期限なし", ""];
  const d = diffDays(deadline(i));
  const span = (n: number) => (n > 90 ? `${Math.round(n / 30)}ヶ月` : `${n}日`);
  if (i.thawed_at) return d < 0 ? [`${span(-d)}すぎ`, "解凍済み"] : d === 0 ? ["今日中", "解凍済み"] : ["明日まで", "解凍済み"];
  if (isFrozen(i)) return d < 0 ? [`${span(-d)}すぎ`, "冷凍の目安"] : [`あと${span(d)}`, "冷凍"];
  if (i.type === "bought") {
    // 購入日からの目安
    if (d < 0) return [`${span(-d)}すぎ`, "目安"];
    if (d === 0) return ["今日ごろ", "使い切り目安"];
    if (d === 1) return ["明日ごろ", "使い切り目安"];
    return [`あと${span(d)}`, "目安"];
  }
  const kind = i.type === "shohi" ? "消費期限" : "賞味期限";
  if (d < 0) return [`${span(-d)}すぎ`, kind];
  if (d === 0) return ["今日まで", kind];
  if (d === 1) return ["明日まで", kind];
  return [`あと${span(d)}`, kind];
}
export function longLabel(i: Item): string {
  if (deadline(i) === NO_DEADLINE) return "期限なし";
  const d = diffDays(deadline(i));
  if (i.thawed_at) return d < 0 ? `解凍から${-d + 1}日たっています` : d === 0 ? "解凍済み・今日中に" : "解凍済み・明日までに";
  if (isFrozen(i)) return d < 0 ? `${md(i.frozen_at!)}冷凍・目安を${-d}日すぎています` : `${md(i.frozen_at!)}冷凍・あと${d}日`;
  const b = i.type === "bought";
  if (d < 0) return `${-d}日すぎています`;
  if (d === 0) return b ? "今日が使い切り目安" : "今日まで";
  return b ? `あと${d}日が目安` : `あと${d}日`;
}
/** 保存する「期限の日」(期限なしの日用品は null) */
export const dueOf = (i: Item): string | null => (i.type === "none" ? null : deadline(i));
export const byDeadline = (a: Item, b: Item) => deadline(a).localeCompare(deadline(b));

/* ---------- 数量 ---------- */
/** 1.5 → "1½"、0.5 → "½"、2 → "2" */
export const fmtQty = (n: number) => {
  const v = Math.round(Number(n) * 100) / 100;
  const w = Math.floor(v), r = Math.round((v - w) * 100) / 100;
  if (r === 0) return String(w);
  if (r === 0.5) return w ? `${w}½` : "½";
  if (r === 0.25) return w ? `${w}¼` : "¼";
  if (r === 0.75) return w ? `${w}¾` : "¾";
  return String(v);
};
/** 入力された数(½などの小数もそのまま。0以下・空は1) */
export const qtyOf = (v: number | string) => { const n = Number(v); return n > 0 ? Math.round(n * 100) / 100 : 1; };
/** DB(リアルタイム含む)から来た行の数量を数値にそろえる */
export const normItem = (x: Item): Item => ({ ...x, qty: Number(x.qty) });

/* ---------- レシピ ---------- */
export type AnyRecipe = Recipe & { id?: string; custom?: boolean; memo?: string };
export type ScoredRecipe = { r: AnyRecipe; miss: string[]; all: Item[]; hot: Item[] };

/** 材料として同じものとみなす食品(冷凍うどん → うどん など) */
const SAME_AS: Record<string, string> = { "冷凍うどん": "うどん" };
const baseCanon = (n: string) => { const c = canon(n); return SAME_AS[c] ?? c; };

/**
 * ストックの食品が材料に当てはまるか。
 * 食品データにあるものは「同じ食品か」で判定する(「玉ねぎ」は「ねぎ」に当てはまらない)。
 * データにない食品だけ、名前に材料名が含まれるかで判定する。
 */
export const matchIngredient = (itemName: string, ing: string) =>
  baseCanon(itemName) === baseCanon(ing) || (!lookupFood(itemName) && ing.length >= 2 && itemName.includes(ing));

/**
 * 食品データで、ちがう物をひとまとめにしている項目(「お菓子」にチョコもポテトチップスも入っている など)。
 * 保存のコツやレシピの材料にはこれでよいが、「同じ物か」を見るときは、名前どうしで比べる
 */
const BROAD = new Set(["きのこ", "ピーマン", "鶏肉", "豚肉", "牛肉", "鮭", "ごま油", "砂糖", "コンソメ", "うどん", "冷凍餃子", "お菓子", "焼肉のたれ", "料理酒", "カレールー"]);
const squash = (n: string) => n.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
/**
 * 同じ物か(登録のときの「すでにストックにあります」・買い物リストの重複・残りわずかの印を外すとき)。
 * 例:「玉ねぎ」と「たまねぎ」・「牛乳」と「明治 おいしい牛乳」は同じ。「湖池屋 ポテトチップス」と「チョコバッキー」はちがう(どちらも「お菓子」だが別の物)。
 * メーカー名の付いた商品どうしは、名前どうしで比べる
 */
export function sameItem(a: string, b: string) {
  const fa = lookupFood(a), fb = lookupFood(b);
  if (fa && fb && fa.k[0] === fb.k[0] && BROAD.has(fa.k[0])) {
    const x = squash(a), y = squash(b);
    return x.includes(y) || y.includes(x); // 「ポテトチップス」と「湖池屋 ポテトチップス のり塩」は同じ物とみなす
  }
  // どちらもメーカー名などが付いた商品名なら、名前どうしで比べる(「ひかり味噌 円熟こうじみそ」と「◯◯ 合わせみそ」は別の物)
  if (fa && fb && fa.k[0] === fb.k[0] && !isPlain(a, fa.k) && !isPlain(b, fb.k)) {
    const x = squash(a), y = squash(b);
    return x.includes(y) || y.includes(x);
  }
  return matchIngredient(a, b) || matchIngredient(b, a);
}
/** 「たまねぎ」「牛乳」のように、食品の名前だけ(商品名ではない) */
const isPlain = (name: string, keys: string[]) => keys.some((k) => squash(k) === squash(name));

/** 材料名に合うストックを探す("A|B" はどちらか) */
export function findStock(ing: string, items: Item[]): Item | undefined {
  const stock = items.filter((i) => i.qty > 0);
  return ing.split("|").map((a) => stock.find((i) => matchIngredient(i.name, a))).find(Boolean);
}

export const toRecipe = (h: HouseRecipe): AnyRecipe =>
  ({ n: h.name, e: h.emoji || "🍳", need: h.need, opt: h.opt, id: h.id, custom: true, memo: h.memo });

export function scoreOne(r: AnyRecipe, items: Item[]): ScoredRecipe {
  const have: Item[] = [];
  const miss: string[] = [];
  r.need.forEach((ing) => { const it = findStock(ing, items); if (it) have.push(it); else miss.push(ing.split("|")[0]); });
  const opt = r.opt.map((ing) => findStock(ing, items)).filter((x): x is Item => Boolean(x));
  const all = [...new Set([...have, ...opt])];
  return { r, miss, all, hot: all.filter(isHot) };
}
const byScore = (a: ScoredRecipe, b: ScoredRecipe) =>
  a.miss.length - b.miss.length || b.hot.length - a.hot.length || b.all.length - a.all.length;

/** 作れそうなレシピ(足りないのが1品まで)。自分のレシピも含める */
export function scoreRecipes(items: Item[], custom: HouseRecipe[] = []): ScoredRecipe[] {
  return [...RECIPES, ...custom.map(toRecipe)].map((r) => scoreOne(r, items))
    .filter((x) => x.miss.length === 0 || (x.miss.length === 1 && x.all.length >= 1))
    .sort(byScore);
}
/** 自分のレシピは全部(作れる順) */
export const scoreCustom = (items: Item[], custom: HouseRecipe[]) =>
  custom.map(toRecipe).map((r) => scoreOne(r, items)).sort(byScore);

/** 「作った!」の最初の減らし方:少しずつ使うもの(調味料・米・パスタなど)は減らさない */
export function defaultCookAction(i: Item): CookAction {
  if (i.cat === "season") return "keep";
  const c = canon(i.name);
  if (["米", "パスタ", "砂糖", "ごま油"].includes(c)) return "keep";
  return "one";
}

/** トーストなどHTMLに入れる文字列をエスケープ */
export const esc = (s: string) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

/* ---------- ストック確認 ---------- */
export const DEFAULT_INTERVALS: Record<Store, number> = { fridge: 10, freezer: 10, vege: 7, room: 30 };
export const PLACE_NAME: Record<Store, string> = { fridge: "冷蔵庫", vege: "野菜室", freezer: "冷凍庫", room: "常温" };
const day = (iso: string) => iso.slice(0, 10);
/** 何日前か(今日なら0) */
export const daysSince = (date: string) => -diffDays(day(date));
export const intervalOf = (h: Household, s: Store) => Number(h.check_intervals?.[s]) || DEFAULT_INTERVALS[s];
/** その場所を最後に確認した日(まだなら世帯を作った日) */
export const lastCheck = (h: Household, s: Store) => h.check_log?.[s] ?? day(h.created_at ?? new Date().toISOString());
/** 確認の時期が来ている場所(食品が入っている場所だけ) */
export const dueStores = (h: Household, items: Item[]) =>
  STORES.filter((s) => items.some((i) => i.store === s) && daysSince(lastCheck(h, s)) >= intervalOf(h, s));

/** 確認したほうがいい食品:期限が近いもの+しばらく確認していないもの */
export function checkTargets(h: Household, items: Item[], place: Store | "all"): Item[] {
  return items
    .filter((i) => place === "all" || i.store === place)
    .filter((i) => isUrgent(i) || daysSince(i.checked_at ?? day(i.created_at)) >= intervalOf(h, i.store))
    .sort((a, b) => Number(isUrgent(b)) - Number(isUrgent(a)) || byDeadline(a, b));
}

/* ---------- 残りわずか・予備 ---------- */
export const isLow = (i: Item) => Boolean(i.low_at);
/** 予備として数えるもの(調味料・主食・缶詰など、本・袋・箱で持つもの) */
/** 「使いかけ＋予備」で数えるのは、少しずつ使う調味料だけ。プリンや缶詰はそのまま「2個」 */
const SPARE_CATS = ["season"];
/** 日用品は「ストックにある時点で予備」なので、予備の数え方をしない(9箱は9箱と表示) */
export const hasSpareStyle = (i: Pick<Item, "cat" | "unit" | "kind">) => !isDaily(i) && !isDailyCat(i.cat) && SPARE_CATS.includes(i.cat);
/** 予備の数(使いかけ1つを除いた数。予備の考え方をしない食品は0) */
export const spareCount = (i: Item) => (hasSpareStyle(i) && i.qty > 1 ? Math.floor(i.qty - 1) : 0);
/** 数量の表示:「1本＋予備1」または「3個」 */
export const qtyText = (i: Item) => {
  // 箱・パック買い:箱がそろっているときは「60個(30個入り×2箱)」、使い始めたら「48個」
  const ps = i.pack_size ?? 0;
  if (ps >= 2 && i.qty >= ps && Math.abs(i.qty / ps - Math.round(i.qty / ps)) < 1e-9)
    return `${fmtQty(i.qty)}${i.unit}(${ps}${i.unit}入り×${Math.round(i.qty / ps)}${i.pack_unit || "箱"})`;
  const sp = spareCount(i);
  return sp > 0 ? `${fmtQty(i.qty - sp)}${i.unit}＋予備${sp}` : `${fmtQty(i.qty)}${i.unit}`;
};
/** 登録しようとしている食品と同じもの(買いすぎ防止) */
export const sameStock = (items: Item[], name: string, excludeId?: string) =>
  name.trim() ? items.filter((i) => i.id !== excludeId && i.qty > 0 && sameItem(i.name, name.trim())) : [];

/* ---------- 買い物リスト ---------- */
/** スーパーの売り場の順 */
export const SHOP_ORDER = ["veg", "meat", "dairy", "processed", "staple", "frozen", "season", "snack", "drink", "other", ...DAILY_CATS.map((c) => c.id)];
/** 売り場:日用品の分類が分かっていればそれ、次に日用品の名前、最後に食品データ */
export const shopCat = (name: string, fallback = "other") =>
  isDailyCat(fallback) ? fallback : guessDailyCat(name) ?? guessFoodCat(name) ?? fallback;
/** 同じ物か(買い物リストの重複チェック用) */
export const sameThing = (a: string, b: string) => sameItem(a, b) || a.trim() === b.trim();
