// アプリからの「表の読み書き」(Supabase の supabase.from(...) の代わり)
// ・使える表と列は下の TABLES に書いたものだけ
// ・どの操作にも「自分の家庭の分だけ」の条件をサーバーで必ず付ける(Supabase の RLS と同じ決まり)
import type { D1Database, D1PreparedStatement } from "./env";
import type { Session } from "./auth";
import { syncVotes } from "./dict";
import { ApiError, isUuid, nowIso, uuid } from "./util";

type ColType = "text" | "int" | "real" | "bool" | "json";
type Scope = "household" | "household_self" | "user";
type TableCfg = {
  cols: Record<string, ColType>;
  pk: string[];
  scope: Scope;
  ops: ("select" | "insert" | "update" | "delete")[];
  /** 書き換えてよい列(insert/update)。無ければ id・家庭・作成者・作成日時以外 */
  writable?: string[];
  /** update / delete は自分の行だけ(家族の表示名など) */
  ownRowsOnly?: boolean;
  newId?: boolean;
  createdBy?: boolean;
  touch?: boolean;
  votes?: "home" | "dict";
  /** 家族の画面に知らせる(households.rev を進める) */
  live?: boolean;
};

const T = (s: string): Record<string, ColType> =>
  Object.fromEntries(s.trim().split(/\s+/).map((x) => { const [k, t] = x.split(":"); return [k, (t ?? "text") as ColType]; }));

export const TABLES: Record<string, TableCfg> = {
  households: {
    cols: T("id name invite_code categories:json check_intervals:json check_log:json places:json food_places:json created_at"),
    pk: ["id"], scope: "household_self", ops: ["select", "update"], live: true,
    writable: ["name", "categories", "check_intervals", "check_log", "places", "food_places"],
  },
  household_members: {
    cols: T("household_id user_id display_name role joined_at"),
    pk: ["household_id", "user_id"], scope: "household", ops: ["select", "update", "delete"],
    writable: ["display_name"], ownRowsOnly: true, live: true,
  },
  items: {
    cols: T(`id household_id name cat store type date est:int qty:real unit memo opened:bool opened_at code created_by created_at updated_at
             frozen_at frozen_days:int thawed_at checked_at low_at kind place due pack_size:int pack_unit low_qty:real`),
    pk: ["id"], scope: "household", ops: ["select", "insert", "update", "delete"], newId: true, createdBy: true, touch: true, live: true,
  },
  barcodes: {
    cols: T("household_id code name cat store type unit est:int updated_at kind place pack_size:int pack_unit low_qty:real"),
    pk: ["household_id", "code"], scope: "household", ops: ["select", "insert", "update", "delete"], votes: "home", live: true,
  },
  household_recipes: {
    cols: T("id household_id name emoji need:json opt:json memo created_by created_at updated_at"),
    pk: ["id"], scope: "household", ops: ["select", "insert", "update", "delete"], newId: true, createdBy: true, touch: true, live: true,
  },
  shopping_items: {
    cols: T("id household_id name cat note checked:bool source source_note item_id created_by created_at"),
    pk: ["id"], scope: "household", ops: ["select", "insert", "update", "delete"], newId: true, createdBy: true, live: true,
  },
  cook_logs: {
    cols: T("id household_id recipe amounts:json created_by created_at"),
    pk: ["id"], scope: "household", ops: ["select", "insert", "update", "delete"], newId: true, createdBy: true,
  },
  dict_entries: {
    cols: T("household_id code name kind cat store type unit created_by updated_at pack_size:int pack_unit"),
    pk: ["household_id", "code"], scope: "household", ops: ["select", "insert", "update", "delete"], createdBy: true, votes: "dict",
  },
  push_subscriptions: {
    cols: T("id user_id household_id endpoint p256dh auth hour:int enabled:bool last_sent created_at device"),
    pk: ["id"], scope: "user", ops: ["select", "insert", "update", "delete"], newId: true,
    writable: ["household_id", "endpoint", "p256dh", "auth", "hour", "enabled", "last_sent", "device"],
  },
};

const PROTECTED = new Set(["id", "household_id", "user_id", "created_by", "created_at"]);

export type Filter = { col: string; op: "eq" | "in" | "is"; val: unknown };
export type Query = {
  table: string;
  op: "select" | "insert" | "update" | "upsert" | "delete";
  columns?: string | null;        // 返してほしい列("*" や "id,qty")。null なら返さない
  filters?: Filter[];
  order?: { col: string; asc: boolean }[];
  limit?: number;
  values?: Record<string, unknown> | Record<string, unknown>[];
  onConflict?: string;
  single?: "single" | "maybe";
};

const MEMBER_OF = "(select m.household_id from household_members m where m.user_id = ?)";

function cfgOf(table: string) {
  const c = Object.prototype.hasOwnProperty.call(TABLES, table) ? TABLES[table] : undefined;
  if (!c) throw new ApiError(`relation "${table}" does not exist`, 404, "42P01");
  return c;
}
function colOk(c: TableCfg, col: string, table: string) {
  if (!Object.prototype.hasOwnProperty.call(c.cols, col)) throw new ApiError(`column ${table}.${col} does not exist`, 400, "42703");
  return col;
}

/** アプリの値 → データベースの値 */
function toDb(t: ColType, v: unknown): unknown {
  if (v === undefined || v === null) return null;
  switch (t) {
    case "bool": return v ? 1 : 0;
    case "json": return JSON.stringify(v);
    case "int": case "real": {
      const n = Number(v);
      if (!Number.isFinite(n)) throw new ApiError(`invalid number: ${String(v)}`, 400, "22P02");
      return t === "int" ? Math.trunc(n) : n;
    }
    default: return typeof v === "string" ? v : String(v);
  }
}
/** データベースの値 → アプリの値 */
export function fromDb(c: TableCfg, row: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    const t = c.cols[k];
    if (t === "bool") out[k] = v == null ? null : Boolean(v);
    else if (t === "json") out[k] = typeof v === "string" ? JSON.parse(v) : v;
    else out[k] = v;
  }
  return out;
}

function scopeSql(c: TableCfg, me: string, write: boolean, p = ""): [string, unknown[]] {
  const parts: string[] = [];
  const args: unknown[] = [];
  if (c.scope === "household") { parts.push(`${p}household_id in ${MEMBER_OF}`); args.push(me); }
  if (c.scope === "household_self") { parts.push(`${p}id in ${MEMBER_OF}`); args.push(me); }
  if (c.scope === "user") { parts.push(`${p}user_id = ?`); args.push(me); }
  if (write && c.ownRowsOnly) { parts.push(`${p}user_id = ?`); args.push(me); }
  return [parts.join(" and "), args];
}

function whereSql(c: TableCfg, q: Query, me: string, write: boolean): [string, unknown[]] {
  const [scope, args] = scopeSql(c, me, write);
  const parts = [scope];
  for (const f of q.filters ?? []) {
    const col = colOk(c, f.col, q.table);
    if (f.op === "eq") {
      if (f.val === null) parts.push(`${col} is null`);
      else { parts.push(`${col} = ?`); args.push(toDb(c.cols[col], f.val)); }
    } else if (f.op === "in") {
      if (!Array.isArray(f.val)) throw new ApiError("in() needs a list", 400);
      if (f.val.length > 1000) throw new ApiError("too many values", 400);
      parts.push(`${col} in (select value from json_each(?))`);
      args.push(JSON.stringify(f.val.map((v) => toDb(c.cols[col], v))));
    } else if (f.op === "is") {
      if (f.val === null) parts.push(`${col} is null`);
      else if (f.val === true || f.val === false) parts.push(`${col} = ${f.val ? 1 : 0}`);
      else throw new ApiError("is() supports null / true / false", 400);
    } else {
      throw new ApiError("unknown filter", 400);
    }
  }
  return [parts.join(" and "), args];
}

function returning(c: TableCfg, q: Query) {
  const want = q.columns == null ? null : q.columns.trim();
  if (want === null) return null;
  if (want === "" || want === "*") return Object.keys(c.cols);
  return want.split(",").map((s) => colOk(c, s.trim(), q.table));
}

function project(c: TableCfg, rows: Record<string, unknown>[], cols: string[] | null) {
  if (!cols) return null;
  return rows.map((r) => fromDb(c, Object.fromEntries(cols.map((k) => [k, r[k] ?? null]))));
}

function writeCols(c: TableCfg, table: string, row: Record<string, unknown>, insert: boolean) {
  const out: [string, unknown][] = [];
  for (const [k, v] of Object.entries(row)) {
    if (v === undefined) continue;
    colOk(c, k, table);
    const allowed = c.writable
      ? c.writable.includes(k) || (insert && (k === "id" || k === "household_id"))
      : !PROTECTED.has(k) || (insert && (k === "id" || k === "household_id")) || (k === "created_at" && insert);
    if (!allowed) {
      if (k === "created_by" || k === "user_id" || k === "created_at" || k === "updated_at") continue; // サーバーが入れる列は無視
      throw new ApiError(`column ${table}.${k} cannot be changed`, 403, "42501");
    }
    if (k === "id" && !isUuid(v)) throw new ApiError("invalid input syntax for type uuid", 400, "22P02");
    out.push([k, toDb(c.cols[k], v)]);
  }
  return out;
}

async function myHouseholds(db: D1Database, me: string) {
  const { results } = await db.prepare("select household_id from household_members where user_id = ?").bind(me).all<{ household_id: string }>();
  return new Set(results.map((r) => r.household_id));
}

/** 家族の画面に「変わった」と知らせる。新しい番号を返す({家庭ID: 番号}) */
export async function bumpRev(db: D1Database, hids: Iterable<string>) {
  const ids = [...new Set(hids)].filter(Boolean);
  if (!ids.length) return {};
  const res = await db.batch(ids.map((h) => db.prepare("update households set rev = rev + 1 where id = ? returning id, rev").bind(h)));
  return Object.fromEntries(res.flatMap((r) => r.results as { id: string; rev: number }[]).map((r) => [r.id, r.rev]));
}

export async function runQuery(db: D1Database, s: Session, q: Query): Promise<{ data: unknown; rev?: Record<string, number> }> {
  const c = cfgOf(q.table);
  const me = s.user.id;
  const op = q.op === "upsert" ? "insert" : q.op;
  if (!c.ops.includes(op)) throw new ApiError(`permission denied for table ${q.table}`, 403, "42501");
  const cols = returning(c, q);

  if (q.op === "select") {
    const [where, args] = whereSql(c, q, me, false);
    let sql = `select ${(cols ?? Object.keys(c.cols)).join(", ")} from ${q.table} where ${where}`;
    if (q.order?.length) sql += " order by " + q.order.map((o) => `${colOk(c, o.col, q.table)} ${o.asc ? "asc" : "desc"}`).join(", ");
    const limit = Math.min(Math.max(Math.trunc(Number(q.limit ?? 5000)) || 1, 1), 5000);
    sql += ` limit ${limit}`;
    const { results } = await db.prepare(sql).bind(...args).all();
    return { data: project(c, results, cols ?? Object.keys(c.cols)) };
  }

  let changed: Record<string, unknown>[] = [];
  if (q.op === "insert" || q.op === "upsert") {
    const rows = Array.isArray(q.values) ? q.values : q.values ? [q.values] : [];
    if (!rows.length) return { data: cols ? [] : null };
    if (rows.length > 500) throw new ApiError("too many rows", 400);
    const mine = c.scope === "user" || c.scope === "household" ? await myHouseholds(db, me) : new Set<string>();
    const conflict = (q.onConflict ? q.onConflict.split(",").map((x) => colOk(c, x.trim(), q.table)) : c.pk);
    const stmts: D1PreparedStatement[] = [];
    for (const raw of rows) {
      const pairs = writeCols(c, q.table, raw, true);
      const set = new Map(pairs);
      if (c.newId && !set.has("id")) set.set("id", uuid());
      if (c.createdBy) set.set("created_by", me);
      if (c.scope === "user") set.set("user_id", me);
      const hid = set.get("household_id");
      if (c.scope !== "household_self" && (typeof hid !== "string" || !mine.has(hid))) {
        throw new ApiError(`new row violates row-level security policy for table "${q.table}"`, 403, "42501");
      }
      if (c.touch && q.op === "upsert") set.set("updated_at", nowIso());
      const keys = [...set.keys()];
      let sql = `insert into ${q.table} (${keys.join(", ")}) values (${keys.map(() => "?").join(", ")})`;
      if (q.op === "upsert") {
        const upd = keys.filter((k) => !conflict.includes(k) && k !== "id" && k !== "created_by" && k !== "user_id");
        const [scope, sargs] = scopeSql(c, me, true, q.table + ".");
        sql += ` on conflict (${conflict.join(", ")}) do ` +
          (upd.length ? `update set ${upd.map((k) => `${k} = excluded.${k}`).join(", ")} where ${scope}` : "nothing");
        stmts.push(db.prepare(sql + " returning *").bind(...keys.map((k) => set.get(k)), ...(upd.length ? sargs : [])));
      } else {
        stmts.push(db.prepare(sql + " returning *").bind(...keys.map((k) => set.get(k))));
      }
    }
    const res = await db.batch(stmts);
    changed = res.flatMap((r) => r.results as Record<string, unknown>[]);
  } else if (q.op === "update") {
    const patch = q.values && !Array.isArray(q.values) ? q.values : {};
    const pairs = writeCols(c, q.table, patch, false);
    if (c.touch) pairs.push(["updated_at", nowIso()]);
    if (!pairs.length) throw new ApiError("nothing to update", 400);
    const [where, args] = whereSql(c, q, me, true);
    if (!(q.filters ?? []).length) throw new ApiError("UPDATE requires a WHERE clause", 400, "21000");
    const sql = `update ${q.table} set ${pairs.map(([k]) => `${k} = ?`).join(", ")} where ${where} returning *`;
    changed = (await db.prepare(sql).bind(...pairs.map(([, v]) => v), ...args).all()).results;
  } else if (q.op === "delete") {
    const [where, args] = whereSql(c, q, me, true);
    if (!(q.filters ?? []).length) throw new ApiError("DELETE requires a WHERE clause", 400, "21000");
    changed = (await db.prepare(`delete from ${q.table} where ${where} returning *`).bind(...args).all()).results;
  }

  // あとしまつ:辞書の票・家族の画面への知らせ
  if (c.votes && changed.length) await syncVotes(db, c.votes, changed.map((r) => ({ household_id: String(r.household_id), code: String(r.code) })));
  const rev = c.live && changed.length ? await bumpRev(db, changed.map((r) => String(q.table === "households" ? r.id : r.household_id))) : undefined;
  return { data: project(c, changed, cols), rev };
}
