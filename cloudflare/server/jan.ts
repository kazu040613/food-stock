// 商品情報API(TanaHaru Networks)の中継(前の Supabase の jan 関数)
// - API キーは Cloudflare の Secrets(JAN_API_KEY)だけに置き、アプリには見せない
// - ログイン中の人だけが使える。1人1分20回まで
// - 結果は保存して使い回す(見つかったもの30日・見つからなかったもの7日)
// - dict: true のときは、先に「みんなの辞書」を調べ、なかったときだけ API に問い合わせる
import type { Env } from "./env";
import type { Session } from "./auth";
import { lookup } from "./dict";
import { fromApi, fromApiError, isInstore, validJan, type ApiProduct, type Result } from "./jan-core";
import { jstToday, nowIso } from "./util";

const base = (env: Env) => env.JAN_API_BASE ?? "https://jancode.tanaharu.jp/api/v1";
const off = (env: Env) => env.JAN_API === "off";
const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

async function cachePut(env: Env, code: string, found: boolean, display: string | null, name: string | null, maker: string | null, genre: string | null) {
  await env.DB.prepare(
    `insert into jan_cache (code, found, display_name, name, maker, genre, fetched_at) values (?, ?, ?, ?, ?, ?, ?)
     on conflict (code) do update set found = excluded.found, display_name = excluded.display_name, name = excluded.name,
       maker = excluded.maker, genre = excluded.genre, fetched_at = excluded.fetched_at`,
  ).bind(code, found ? 1 : 0, display, name, maker, genre, nowIso()).run();
}

/** 接続確認:テスト用コードでAPIにつながるか(ログイン不要)。30分覚えておく。force でも1分に1回まで */
export async function janSelftest(env: Env, force: boolean) {
  if (off(env)) return { ok: false, off: true, reason: "off" };
  if (!env.JAN_API_KEY) return { ok: false, reason: "no_key" };
  const db = env.DB;
  const keep = force ? 60_000 : 30 * 60_000;
  const r = await db.prepare("select ok, info, checked_at from jan_selftest where id = 1").first<{ ok: number | null; info: string | null; checked_at: string | null }>();
  if (r?.checked_at && r.checked_at > ago(keep) && r.ok !== null) {
    return r.ok ? { ok: true, name: r.info, checked_at: r.checked_at, cached: true } : { ok: false, reason: r.info, checked_at: r.checked_at, cached: true };
  }
  // 確認中として時刻だけ先に進める(同時に何人開いても1回で済む)
  const claim = await db.prepare("update jan_selftest set checked_at = ? where id = 1 and (checked_at is null or checked_at <= ?) returning id").bind(nowIso(), ago(keep)).first();
  if (!claim && r?.ok != null) return r.ok ? { ok: true, name: r.info, checked_at: r.checked_at, cached: true } : { ok: false, reason: r.info, checked_at: r.checked_at, cached: true };
  let out: { ok: boolean; name?: string; reason?: string };
  try {
    const res = await fetch(`${base(env)}/products/2000000000008`, { headers: { "X-API-Key": env.JAN_API_KEY }, signal: AbortSignal.timeout(8000) });
    if (!res.ok) out = { ok: false, reason: `HTTP ${res.status}` };
    else {
      const p = fromApi((await res.json()) as ApiProduct);
      out = p.found ? { ok: true, name: p.name } : { ok: false, reason: "not_found" };
    }
  } catch (e) {
    out = { ok: false, reason: String((e as Error)?.message ?? e).slice(0, 100) };
  }
  await db.prepare("update jan_selftest set ok = ?, info = ?, checked_at = ? where id = 1")
    .bind(out.ok ? 1 : 0, (out.ok ? out.name ?? "" : out.reason ?? "").slice(0, 120), nowIso()).run();
  return { ...out, checked_at: nowIso(), cached: false };
}

/**
 * 名前を調べる。count: true(家庭のアプリの読み取り)のときだけ、名前が出たかを1日ごとの件数に足す。
 * 辞書づくりの読み取りは「まだ無い物」を探すので数えない。お店独自の番号・通信の失敗も数えない
 */
export async function janLookup(env: Env, s: Session, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const r = await find(env, s, body);
  if (body.count === true) {
    const kind = r.found ? (r.source === "dict" ? "dict" : "api") : r.reason === "not_found" || r.reason === "no_key" ? "none" : null;
    if (kind) {
      await env.DB.prepare("insert into scan_days (day, result, n) values (?, ?, 1) on conflict (day, result) do update set n = n + 1")
        .bind(jstToday(), kind).run().catch((e) => console.error("scan count failed", e)); // 数えられなくても検索は返す
    }
  }
  return r;
}

async function find(env: Env, s: Session, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const db = env.DB;
  const code = String(body.code ?? "").trim();

  if (body.dict === true && /^[0-9]{8,14}$/.test(code)) {
    const [r] = (await lookup(db, s.user.id, code)) as Record<string, unknown>[];
    if (r?.name) return { found: true, source: "dict", ...r };
  }

  if (!validJan(code)) return { found: false, reason: "invalid" } satisfies Result;
  if (isInstore(code)) return { found: false, reason: "instore" } satisfies Result;

  if (off(env)) return { found: false, reason: "no_key" } satisfies Result;

  const row = await db.prepare("select * from jan_cache where code = ? and fetched_at > case when found = 1 then ? else ? end")
    .bind(code, ago(30 * 86400_000), ago(7 * 86400_000)).first<{ found: number; display_name: string | null; name: string | null; maker: string | null; genre: string | null }>();
  if (row) {
    return row.found
      ? { found: true, name: row.display_name ?? row.name, maker: row.maker ?? "", genre: row.genre ?? "" }
      : { found: false, reason: "not_found" };
  }

  if (!env.JAN_API_KEY) return { found: false, reason: "no_key" } satisfies Result;

  // 1人あたり1分に20回まで
  await db.prepare("delete from jan_calls where at < ?").bind(ago(10 * 60_000)).run();
  const n = await db.prepare("select count(*) n from jan_calls where user_id = ? and at > ?").bind(s.user.id, ago(60_000)).first<{ n: number }>();
  if ((n?.n ?? 0) >= 20) return { found: false, reason: "rate_limited" } satisfies Result;
  await db.prepare("insert into jan_calls (user_id) values (?)").bind(s.user.id).run();

  let res: Response;
  try {
    res = await fetch(`${base(env)}/products/${encodeURIComponent(code)}`, { headers: { "X-API-Key": env.JAN_API_KEY }, signal: AbortSignal.timeout(8000) });
  } catch {
    return { found: false, reason: "error" } satisfies Result;
  }
  if (res.ok) {
    const p = (await res.json()) as ApiProduct;
    const r = fromApi(p);
    if (r.found) await cachePut(env, code, true, r.name, p.name ?? "", r.maker, r.genre);
    return r;
  }
  let errCode: string | undefined;
  try { errCode = ((await res.json()) as { error?: { code?: string } })?.error?.code; } catch { /* 本文なし */ }
  const r = fromApiError(res.status, errCode);
  if (r.found === false && r.reason === "not_found") await cachePut(env, code, false, null, null, null, null);
  return r;
}
