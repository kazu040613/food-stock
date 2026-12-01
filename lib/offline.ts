/** 電波がないときのための保存(このスマホの中だけ) */
import type { Barcode, Household, HouseRecipe, Item, Member, ShoppingItem } from "./types";

export type Snapshot = {
  at: string;
  household: Household; members: Member[]; items: Item[]; barcodes: Barcode[]; recipes: HouseRecipe[]; shopping: ShoppingItem[];
};

const snapKey = (hid: string) => "food-stock-snap-v1-" + hid;
const pendKey = (hid: string) => "food-stock-pending-v1-" + hid;
const hidKey = (uid: string) => "food-stock-hid-" + uid;

export const isOnline = () => (typeof navigator === "undefined" ? true : navigator.onLine !== false);
/** 通信できなかったことによるエラーか */
export const isNetErr = (m?: string | null) => !isOnline() || /fetch|network|Load failed|Failed to|timeout/i.test(m ?? "");

export function saveSnap(hid: string, s: Omit<Snapshot, "at">) {
  try { localStorage.setItem(snapKey(hid), JSON.stringify({ ...s, at: new Date().toISOString() })); } catch {}
}
export function loadSnap(hid: string): Snapshot | null {
  try { const v = localStorage.getItem(snapKey(hid)); return v ? (JSON.parse(v) as Snapshot) : null; } catch { return null; }
}

/** 買い物リストのチェック(電波が戻ったら送る)。id → チェックの状態 */
export function loadPending(hid: string): Record<string, boolean> {
  try { return JSON.parse(localStorage.getItem(pendKey(hid)) || "{}"); } catch { return {}; }
}
export function setPending(hid: string, p: Record<string, boolean>) {
  try {
    if (Object.keys(p).length) localStorage.setItem(pendKey(hid), JSON.stringify(p));
    else localStorage.removeItem(pendKey(hid));
  } catch {}
}

/** 最後に使った家庭(電波がないときにログイン後の画面を出すため) */
export const rememberHid = (uid: string, hid: string) => { try { localStorage.setItem(hidKey(uid), hid); } catch {} };
export const recallHid = (uid: string) => { try { return localStorage.getItem(hidKey(uid)); } catch { return null; } };

export const fmtAt = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
};
