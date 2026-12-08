// テスト用:Node の SQLite で Cloudflare D1 と同じ形のデータベースを作る
import { DatabaseSync } from "node:sqlite";
import fs from "node:fs";
import path from "node:path";
import type { D1Database, D1PreparedStatement, D1Result } from "../cloudflare/server/env";

const fix = (v: unknown) => (v === undefined ? null : typeof v === "boolean" ? (v ? 1 : 0) : v);
const plain = <T,>(rows: unknown[]) => rows.map((r) => ({ ...(r as object) })) as T[];

export function makeD1(file = ":memory:") {
  const db = new DatabaseSync(file);
  db.exec("pragma foreign_keys = on;");
  const dir = path.join(import.meta.dirname, "..", "cloudflare", "migrations");
  for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) db.exec(fs.readFileSync(path.join(dir, f), "utf8"));

  const stmt = (sql: string, args: unknown[] = []): D1PreparedStatement & { _run(): D1Result } => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async first<T>() { return (this._run().results[0] ?? null) as T | null; },
    async all<T>() { return this._run() as D1Result<T>; },
    async run() { return this._run(); },
    _run() {
      const p = db.prepare(sql);
      const a = args.map(fix) as (string | number | null)[];
      if (/^\s*(select|with)\b|\breturning\b/i.test(sql)) return { results: plain(p.all(...a)) };
      const r = p.run(...a);
      return { results: [], meta: { changes: Number(r.changes) } };
    },
  });

  const d1: D1Database & { raw: DatabaseSync } = {
    raw: db,
    prepare: (sql: string) => stmt(sql),
    async batch(list: D1PreparedStatement[]) {
      db.exec("begin");
      try {
        const out = list.map((s) => (s as ReturnType<typeof stmt>)._run());
        db.exec("commit");
        return out;
      } catch (e) {
        db.exec("rollback");
        throw e;
      }
    },
  };
  return d1;
}
