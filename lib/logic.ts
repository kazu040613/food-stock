import { FOODS, RECIPES, type Food, type Recipe } from "./foods";
import type { Category, Item, Status, Store } from "./types";

export const S: Record<Store, string> = { fridge: "冷蔵", vege: "野菜室", freezer: "冷凍", room: "常温" };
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
export const lookupFood = (name: string): Food | null =>
  name ? KEYS.find((x) => name.includes(x.k))?.f ?? null : null;
export const canon = (name: string) => lookupFood(name)?.k[0] ?? name;
export const catOf = (cats: Category[], id: string): Category =>
  cats.find((c) => c.id === id) ?? { id: "other", name: "その他", icon: "📦" };
export const emojiOf = (i: Pick<Item, "name" | "cat">, cats: Category[]) =>
  lookupFood(i.name)?.e ?? catOf(cats, i.cat).icon;

/* ---------- 期限 ---------- */
export function deadline(i: Item): string {
  let d = i.type === "bought" ? addDays(i.est || 7, i.date) : i.date;
  const f = lookupFood(i.name);
  if (i.opened && i.opened_at && f?.od) {
    const o = addDays(f.od, i.opened_at);
    if (o < d) d = o;
  }
  return d;
}
export function status(i: Item): Status {
  const d = diffDays(deadline(i));
  return d < 0 ? "expired" : d <= 3 ? "soon" : d <= 7 ? "week" : "ok";
}
export const isUrgent = (i: Item) => ["expired", "soon"].includes(status(i));
export const isHot = (i: Item) => ["expired", "soon", "week"].includes(status(i));
export function badge(i: Item): [string, string] {
  const d = diffDays(deadline(i));
  const b = i.type === "bought";
  if (d < 0) return [`${-d}日`, "すぎ"];
  if (d === 0) return ["今日", b ? "目安" : "まで"];
  if (d === 1) return ["明日", b ? "目安" : "まで"];
  if (d > 90) return [`${Math.round(d / 30)}ヶ月`, ""];
  return [`${d}日`, b ? "目安" : "あと"];
}
export function longLabel(i: Item): string {
  const d = diffDays(deadline(i));
  const b = i.type === "bought";
  if (d < 0) return `${-d}日すぎています`;
  if (d === 0) return b ? "今日が使い切り目安" : "今日まで";
  return b ? `あと${d}日が目安` : `あと${d}日`;
}
export const byDeadline = (a: Item, b: Item) => deadline(a).localeCompare(deadline(b));

/* ---------- レシピ ---------- */
export type ScoredRecipe = { r: Recipe; miss: string[]; all: Item[]; hot: Item[] };
export function scoreRecipes(items: Item[]): ScoredRecipe[] {
  const stock = items.filter((i) => i.qty > 0);
  const find = (ing: string) =>
    ing.split("|").map((a) => stock.find((i) => canon(i.name) === a || (a.length >= 2 && i.name.includes(a)))).find(Boolean);
  return RECIPES.map((r) => {
    const have: Item[] = [];
    const miss: string[] = [];
    r.need.forEach((ing) => { const it = find(ing); if (it) have.push(it); else miss.push(ing.split("|")[0]); });
    const opt = r.opt.map(find).filter((x): x is Item => Boolean(x));
    const all = [...new Set([...have, ...opt])];
    return { r, miss, all, hot: all.filter(isHot) };
  })
    .filter((x) => x.miss.length === 0 || (x.miss.length === 1 && x.all.length >= 1))
    .sort((a, b) => a.miss.length - b.miss.length || b.hot.length - a.hot.length || b.all.length - a.all.length);
}

/** トーストなどHTMLに入れる文字列をエスケープ */
export const esc = (s: string) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
