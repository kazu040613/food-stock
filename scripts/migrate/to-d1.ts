// Supabase から取り出した JSON(export.sql の結果)を、Cloudflare D1 に入れる SQL に変える
// 使い方:npx tsx scripts/migrate/to-d1.ts dump.json > d1-import.sql
//        npx wrangler d1 execute kaioki --remote --file d1-import.sql
// ・D1 の中身は全部入れ替わる(何度やっても同じ結果)。Cloudflare 側でログイン中の人はログアウトになる
import fs from "node:fs";
import { TABLES } from "../../cloudflare/server/rest";
import { nkey } from "../../cloudflare/server/util";

type Row = Record<string, unknown>;
type ColType = "text" | "int" | "real" | "bool" | "json" | "time";

/** 表ごとの列(D1 の形)。日時の列は ISO 8601(UTC)にそろえる */
const TIME = new Set(["created_at", "updated_at", "joined_at", "fetched_at", "at", "resolved_at", "last_sign_in_at"]);
const cols = (s: string) => Object.fromEntries(s.trim().split(/\s+/).map((x) => { const [k, t] = x.split(":"); return [k, (t ?? "text") as ColType]; }));
const PRIVATE: Record<string, Record<string, ColType>> = {
  users: cols("id email password_hash display_name created_at last_sign_in_at email_verified_at"),
  app_config: cols("key value"),
  barcode_votes: cols("code household_id source name nkey kind cat store type unit est:int pack_size:int pack_unit created_at updated_at"),
  dict_contributors: cols("user_id invite_code invited_by is_admin:bool active:bool created_at"),
  app_owner: cols("id:int user_id"),
  jan_cache: cols("code found:bool display_name name maker genre fetched_at"),
  feature_days: cols("household_id feature day"),
  dict_overrides: cols("code name kind cat store unit hidden:bool updated_at"),
  dict_admin_log: cols("id:int at code action before:json after:json"),
  dict_reports: cols("id:int code reporter shown_name suggest note status created_at resolved_at"),
};
const colsOf = (t: string): Record<string, ColType> => PRIVATE[t] ?? (TABLES[t].cols as Record<string, ColType>);

// 親 → 子の順(消すときは逆)
const ORDER = [
  "users", "households", "household_members", "items", "barcodes", "household_recipes", "shopping_items", "push_subscriptions",
  "cook_logs", "dict_entries", "app_config", "barcode_votes", "dict_contributors", "app_owner", "jan_cache", "feature_days",
  "dict_overrides", "dict_admin_log", "dict_reports",
];

function lit(t: ColType, k: string, v: unknown): string {
  if (v === null || v === undefined) return "null";
  if (TIME.has(k) && typeof v === "string") return `'${new Date(v).toISOString()}'`;
  switch (t) {
    case "bool": return v ? "1" : "0";
    case "int": case "real": {
      const n = Number(v);
      if (!Number.isFinite(n)) throw new Error(`${k}: ${String(v)}`);
      return String(t === "int" ? Math.trunc(n) : n);
    }
    case "json": return `'${JSON.stringify(v).replace(/'/g, "''")}'`;
    default: return `'${String(v).replace(/'/g, "''")}'`;
  }
}

export function toSql(dump: Record<string, Row[]>) {
  const out: string[] = [
    "-- Supabase から移したデータ(scripts/migrate/to-d1.ts が作成)",
    `-- 取り出した日時:${String(dump.exported_at ?? "")}`,
    "pragma defer_foreign_keys = true;",
    "delete from sessions;", "delete from mfa_factors;", "delete from auth_attempts;", "delete from jan_calls;",
    ...[...ORDER].reverse().map((t) => `delete from ${t};`),
    "update jan_selftest set ok = null, info = null, checked_at = null;",
  ];
  const counts: Record<string, number> = {};
  for (const t of ORDER) {
    const c = colsOf(t);
    let rows = (dump[t] ?? []) as Row[];
    if (t === "app_owner") rows = rows.map((r) => ({ ...r, id: 1 }));
    if (t === "barcode_votes") rows = rows.map((r) => ({ ...r, nkey: nkey(String(r.name)), created_at: r.created_at ?? r.updated_at }));
    if (t === "users") rows = rows.map((r) => ({ ...r, password_hash: r.password_hash || "!", email_verified_at: r.created_at })); // パスワードが無い人はログイン不可。移した人は確認済み
    counts[t] = rows.length;
    for (const r of rows) {
      const keys = Object.keys(c).filter((k) => k in r);
      out.push(`insert into ${t} (${keys.join(", ")}) values (${keys.map((k) => lit(c[k], k, r[k])).join(", ")});`);
    }
  }
  return { sql: out.join("\n") + "\n", counts };
}

if (process.argv[1]?.endsWith("to-d1.ts")) {
  const file = process.argv[2];
  if (!file) { console.error("使い方: npx tsx scripts/migrate/to-d1.ts dump.json > d1-import.sql"); process.exit(1); }
  let j = JSON.parse(fs.readFileSync(file, "utf8"));
  // Management API の結果([{ dump: {...} }])でも、中身だけでも受け付ける
  if (Array.isArray(j)) j = j[0];
  if (j.dump) j = typeof j.dump === "string" ? JSON.parse(j.dump) : j.dump;
  const { sql, counts } = toSql(j);
  process.stdout.write(sql);
  console.error("件数:", JSON.stringify(counts));
}
