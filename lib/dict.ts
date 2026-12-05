import { supabase } from "./supabase";
import type { Barcode, Kind, Store } from "./types";
import { CAT_STORE, guessFoodCat, lookupFood } from "./logic";
import { dailyUnitOf, guessDailyCat } from "./daily";

/** バーコードから見つかった商品。source = みんなの辞書 / 商品データベース(外部API) */
export type SharedHit = Partial<Barcode> & { name: string; source?: "dict" | "api" };

/** みんなで育てるバーコード辞書をひく。見つからなければ null */
export async function lookupShared(code: string): Promise<SharedHit | null> {
  if (!/^[0-9]{8,14}$/.test(code)) return null;
  const { data, error } = await supabase.rpc("barcode_lookup", { p_code: code });
  const r = !error && Array.isArray(data) ? data[0] : null;
  return r ? { ...r, est: r.est ?? null, source: "dict" } : null;
}

/* ---------- 商品データベース(TanaHaru Networks の商品情報API。サーバー経由) ---------- */
const DAILY_GENRE = /日用品|洗剤|掃除|衛生|化粧|コスメ|ヘルスケア|医薬|薬|ペット|文具|雑貨|紙|ティッシュ|家庭用品|台所用品|洗濯|オーラル|ヘアケア|ボディケア|ベビー用品|電池/;
const DAILY_GENRE_CAT: [RegExp, string][] = [
  [/洗剤|掃除|洗濯|台所用洗剤/, "d_clean"],
  [/紙|ティッシュ/, "d_paper"],
  [/化粧|コスメ|ヘアケア|ボディケア|オーラル|衛生|ベビー/, "d_bath"],
  [/医薬|薬|ヘルスケア/, "d_med"],
  [/ラップ|ホイル|保存袋|ポリ袋|ゴミ袋|ごみ袋|キッチン用品|台所用品|割り箸|紙コップ|紙皿/, "d_kitchen"],
  [/電池|文具|雑貨|家庭用品|ペット/, "d_supply"],
];
const FOOD_GENRE: [RegExp, string][] = [
  [/菓子|スイーツ|デザート|アイス/, "snack"],
  [/飲料|飲み物|ドリンク|酒|ビール|ワイン|茶|コーヒー|水/, "drink"],
  [/調味料|ソース|ドレッシング|スパイス|油/, "season"],
  [/乳製品|牛乳|ヨーグルト|チーズ|卵/, "dairy"],
  [/冷凍/, "frozen"],
  [/麺|米|パン|主食|シリアル|粉/, "staple"],
  [/加工|缶詰|レトルト|インスタント|惣菜|練り物|豆腐|納豆/, "processed"],
  [/野菜|果物|フルーツ|きのこ/, "veg"],
  [/肉|魚|水産|畜産|精肉|鮮魚/, "meat"],
];

/** 商品名とジャンルから、食品/日用品・カテゴリ・単位・保存場所を決める */
export function apiHitFrom(name: string, genre = ""): SharedHit {
  const daily = DAILY_GENRE.test(genre) || (!genre && guessDailyCat(name) !== null && guessFoodCat(name) === null);
  if (daily) {
    return { name, kind: "daily", cat: guessDailyCat(name) ?? DAILY_GENRE_CAT.find(([re]) => re.test(genre))?.[1] ?? "d_other", unit: dailyUnitOf(name) ?? "個", store: "room", type: "none", source: "api" };
  }
  const cat = FOOD_GENRE.find(([re]) => re.test(genre))?.[1] ?? guessFoodCat(name) ?? "other";
  const food = lookupFood(name);
  return {
    name, kind: "food" as Kind, cat,
    unit: food?.unit ?? (cat === "drink" ? "本" : "個"),
    store: (food?.st ?? CAT_STORE[cat] ?? "room") as Store, type: food?.type ?? "shomi", source: "api",
  };
}

/* ---------- スマホの中の記録(商品データベースの結果だけ・30日・最大300件) ---------- */
const CACHE_KEY = "kaioki-jan-cache-v1";
const CACHE_DAYS = 30, CACHE_MAX = 300;
type CacheRow = { at: number; hit: SharedHit };
function readCache(): Record<string, CacheRow> {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}"); } catch { return {}; }
}
function cacheGet(code: string): SharedHit | null {
  const r = readCache()[code];
  return r && Date.now() - r.at < CACHE_DAYS * 864e5 ? r.hit : null;
}
function cachePut(code: string, hit: SharedHit) {
  try {
    const c = readCache();
    c[code] = { at: Date.now(), hit };
    const keys = Object.keys(c).sort((x, y) => c[y].at - c[x].at);
    for (const k of keys.slice(CACHE_MAX)) delete c[k];
    localStorage.setItem(CACHE_KEY, JSON.stringify(c));
  } catch { /* 保存できなくても動く */ }
}

/** 12桁(アメリカ等のUPC)は先頭に0を付けて13桁にそろえる */
export const normCode = (code: string) => (/^\d{12}$/.test(code) ? "0" + code : code);

/** バーコードとして正しい番号か(8桁・12桁・13桁、最後の1桁の検算) */
export function validCode(raw: string): boolean {
  const code = normCode(raw);
  if (!/^(\d{8}|\d{13})$/.test(code)) return false;
  const d = code.split("").map(Number);
  const sum = d.slice(0, -1).reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === d[d.length - 1];
}

export type LookupResult = { hit: SharedHit | null; offline?: boolean };

/** みんなの辞書 → 商品データベース を、サーバーへの1回の問い合わせで調べる(スマホの記録があればそれを使う) */
export async function lookupCode(raw: string): Promise<LookupResult> {
  const code = normCode(raw);
  if (!/^[0-9]{8,14}$/.test(code)) return { hit: null };
  const cached = cacheGet(code);
  if (typeof navigator !== "undefined" && !navigator.onLine) return { hit: cached, offline: !cached };
  try {
    const call = supabase.functions.invoke("jan", { body: { code, dict: true } });
    const timeout = new Promise<null>((r) => setTimeout(() => r(null), 8000));
    const res = await Promise.race([call, timeout]);
    const d = res && !res.error ? (res.data as Record<string, unknown> & { found?: boolean; source?: string; name?: string; genre?: string }) : null;
    if (d?.found && d.name) {
      if (d.source === "dict") {
        const { found: _f, source: _s, ...row } = d;
        return { hit: { ...(row as Partial<Barcode>), name: d.name, est: (row.est as number | null) ?? null, source: "dict" } };
      }
      const hit = apiHitFrom(d.name, d.genre ?? "");
      cachePut(code, hit);
      return { hit };
    }
    // 通信できなかったときは、スマホの記録を使う
    return { hit: res ? null : cached, offline: !res && !cached };
  } catch {
    return { hit: cached, offline: !cached };
  }
}

/** みんなの辞書 → 商品データベース の順にひく(見つからなければ null) */
export async function lookupAny(code: string): Promise<SharedHit | null> {
  return (await lookupCode(code)).hit;
}

/** 見つかった場所の言い方 */
export const hitLabel = (h: SharedHit) => (h.source === "api" ? "商品データベース" : "みんなの辞書");
