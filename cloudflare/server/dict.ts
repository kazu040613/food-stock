// みんなで育てるバーコード辞書(Supabase の app_private.barcode_votes まわりの関数を移したもの)
import type { D1Database } from "./env";
import { isJanLike, nfkc, nkey, nowIso } from "./util";

/** 協力者がいる(票を数えてよい)家庭 */
export const TRUSTED = `(select m.household_id from household_members m join dict_contributors c on c.user_id = m.user_id and c.active = 1)`;

type Vote = {
  code: string; household_id: string; source: string; name: string; nkey: string; kind: string; cat: string; store: string;
  type: string; unit: string; est: number | null; pack_size: number | null; pack_unit: string | null; created_at: string; updated_at: string;
};
type Override = { code: string; name: string | null; kind: string | null; cat: string | null; store: string | null; unit: string | null; hidden: number; updated_at: string };

/** 家庭のバーコード記憶・辞書づくりの登録が変わったら、票を作り直す(前の Postgres のトリガーの代わり) */
export async function syncVotes(db: D1Database, source: "home" | "dict", keys: { household_id: string; code: string }[]) {
  const table = source === "home" ? "barcodes" : "dict_entries";
  const seen = new Set<string>();
  for (const k of keys) {
    const id = k.household_id + "|" + k.code;
    if (seen.has(id)) continue;
    seen.add(id);
    const r = await db.prepare(`select * from ${table} where household_id = ? and code = ?`).bind(k.household_id, k.code)
      .first<Record<string, unknown> & { name: string; cat: string }>();
    const name = r ? String(r.name).trim() : "";
    if (!r || !isJanLike(k.code) || name.length < 1 || name.length > 60 || r.cat === "d_med") {
      await db.prepare("delete from barcode_votes where code = ? and household_id = ? and source = ?").bind(k.code, k.household_id, source).run();
      continue;
    }
    await db.prepare(
      `insert into barcode_votes (code, household_id, source, name, nkey, kind, cat, store, type, unit, est, pack_size, pack_unit, created_at, updated_at)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (code, household_id, source) do update set name = excluded.name, nkey = excluded.nkey, kind = excluded.kind,
         cat = excluded.cat, store = excluded.store, type = excluded.type, unit = excluded.unit, est = excluded.est,
         pack_size = excluded.pack_size, pack_unit = excluded.pack_unit, updated_at = excluded.updated_at`,
    ).bind(k.code, k.household_id, source, name, nkey(name), r.kind ?? "food", r.cat, r.store, r.type, r.unit,
      source === "home" ? (r.est ?? null) : null, r.pack_size ?? null, r.pack_unit ?? null, nowIso(), nowIso()).run();
  }
}

export type Effective = {
  name: string; kind: string; cat: string | null; store: string | null; type: string | null; unit: string | null;
  est: number | null; pack_size: number | null; pack_unit: string | null;
  reason: "agreed" | "dict" | "edited" | "hidden"; contributor: string | null; updated_at: string | null;
};

/** 辞書の1件分の「みんなに見せる中身」(直した内容 > 2家庭一致 > 協力者の辞書づくり登録)。家庭の中身は返さない */
export async function effective(db: D1Database, code: string): Promise<Effective | null> {
  const [{ results: votes }, o] = await Promise.all([
    db.prepare(`select * from barcode_votes where code = ? and cat <> 'd_med' and household_id in ${TRUSTED}`).bind(code).all<Vote>(),
    db.prepare("select * from dict_overrides where code = ?").bind(code).first<Override>(),
  ]);
  const byKey = new Map<string, Set<string>>();
  for (const v of votes) (byKey.get(v.nkey) ?? byKey.set(v.nkey, new Set()).get(v.nkey)!).add(v.household_id);
  const base = [
    ...votes.filter((v) => (byKey.get(v.nkey)?.size ?? 0) >= 2).map((v) => ({ rank: 2, reason: "agreed" as const, v })),
    ...votes.filter((v) => v.source === "dict").map((v) => ({ rank: 3, reason: "dict" as const, v })),
  ].sort((a, b) =>
    a.rank - b.rank
    || (a.rank === 2 ? b.v.updated_at.localeCompare(a.v.updated_at) : 0)
    || a.v.created_at.localeCompare(b.v.created_at));
  const b = base[0];
  if (!b?.v.name && !o?.name) return null;
  let contributor: string | null = null;
  if (b?.reason === "dict") {
    const m = await db.prepare(
      `select m.display_name from household_members m join dict_contributors c on c.user_id = m.user_id
       where m.household_id = ? order by c.is_admin desc, m.joined_at limit 1`,
    ).bind(b.v.household_id).first<{ display_name: string }>();
    contributor = m?.display_name ?? null;
  }
  const dates = [o?.updated_at, b?.v.updated_at].filter(Boolean) as string[];
  return {
    name: nfkc(o?.name ?? b!.v.name)!,
    kind: o?.kind ?? b?.v.kind ?? "food",
    cat: o?.cat ?? b?.v.cat ?? null,
    store: o?.store ?? b?.v.store ?? null,
    type: b?.v.type ?? null,
    unit: o?.unit ?? b?.v.unit ?? null,
    est: b?.v.est ?? null,
    pack_size: b?.v.pack_size ?? null,
    pack_unit: b?.v.pack_unit ?? null,
    reason: o?.hidden ? "hidden" : o?.name != null ? "edited" : b!.reason,
    contributor,
    updated_at: dates.length ? dates.sort().at(-1)! : null,
  };
}

/** 辞書に載っているバーコード(隠した物は除く、直して載せた物は含む) */
export async function listedCodes(db: D1Database): Promise<string[]> {
  const { results } = await db.prepare(
    `with t as (select code, household_id, source, nkey from barcode_votes where cat <> 'd_med' and household_id in ${TRUSTED}),
     listed as (
       select code from t where source = 'dict'
       union select code from t group by code, nkey having count(distinct household_id) >= 2
       union select code from dict_overrides where name is not null
     )
     select code from listed where code not in (select code from dict_overrides where hidden = 1)`,
  ).all<{ code: string }>();
  return results.map((r) => r.code);
}

/** 辞書をひく:自分の家庭の登録 → (隠されていなければ)みんなに見せる中身 */
export async function lookup(db: D1Database, me: string, code: string) {
  const own = await db.prepare(
    `select name, kind, cat, store, type, unit, est, pack_size, pack_unit from barcode_votes
     where code = ? and household_id in (select household_id from household_members where user_id = ?)
     order by (source = 'dict') desc, updated_at desc limit 1`,
  ).bind(code, me).first<Record<string, unknown> & { name: string }>();
  if (own) return [{ ...own, name: nfkc(own.name) }];
  const e = await effective(db, code);
  if (!e || e.reason === "hidden" || !e.name) return [];
  const { name, kind, cat, store, type, unit, est, pack_size, pack_unit } = e;
  return [{ name, kind, cat, store, type, unit, est, pack_size, pack_unit }];
}
