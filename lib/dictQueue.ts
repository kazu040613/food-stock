/** まとめて読み取った「名前待ち」の商品。写真ごとこのスマホの中だけに保存する(サーバーには送らない) */
import type { Kind } from "./types";

export type QItem = { code: string; photos: string[]; name: string; kind: Kind; fromDict: boolean; at: number; pack_size?: number | null; pack_unit?: string | null };

const MAX = 80;
const key = (uid: string) => "food-stock-dict-queue-v1-" + uid;

export function loadQueue(uid: string): QItem[] {
  try { return JSON.parse(localStorage.getItem(key(uid)) || "[]") as QItem[]; } catch { return []; }
}

/** 保存。容量オーバーのときは古いものの写真から減らす */
export function saveQueue(uid: string, q: QItem[]): QItem[] {
  let list = q.slice(0, MAX);
  for (let i = 0; i < 40; i++) {
    try { localStorage.setItem(key(uid), JSON.stringify(list)); return list; }
    catch {
      const j = [...list].reverse().findIndex((x) => x.photos.length > 0);
      if (j < 0) { list = list.slice(0, Math.max(1, list.length - 5)); continue; }
      const idx = list.length - 1 - j;
      list = list.map((x, k) => (k === idx ? { ...x, photos: x.photos.slice(0, -1) } : x));
    }
  }
  return list;
}
