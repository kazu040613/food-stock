// 商品情報API(TanaHaru Networks)の中継
// - API キーはサーバー側(Supabase のシークレット JAN_API_KEY)だけに置き、アプリには見せない
// - ログイン中の人だけが使える。1人1分20回まで
// - 結果は保存して使い回す(見つかったもの30日・見つからなかったもの7日)
// - dict: true のときは、先に「みんなの辞書」を調べ、なかったときだけ API に問い合わせる(スマホからは1往復で済む)
import { createClient } from "npm:@supabase/supabase-js@2";
import { fromApi, fromApiError, isInstore, validJan, type ApiProduct, type Result } from "./core.ts";

const BASE = Deno.env.get("JAN_API_BASE") ?? "https://jancode.tanaharu.jp/api/v1";
const SECRET = (() => {
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default as string | undefined; } catch { return undefined; }
})() ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method" }, 405);

  let body: Record<string, unknown> = {};
  try { body = await req.json(); } catch { /* 空のまま */ }

  // 接続確認:テスト用コードでAPIにつながるか確かめる(ログイン不要・テスト用コード以外は引かない)
  // ・結果は30分覚えておき、その間はAPIに問い合わせない。force(更新ボタン・夜間チェック)でも1分に1回まで
  if (body.selftest === true) {
    const key = Deno.env.get("JAN_API_KEY");
    if (!key) return json({ ok: false, reason: "no_key" });
    const { data: claim, error: ce } = await admin.rpc("jan_selftest_claim", { p_force: body.force === true });
    const c = Array.isArray(claim) ? claim[0] : claim;
    if (!ce && c && !c.check_now && c.ok !== null) {
      return json(c.ok ? { ok: true, name: c.info, checked_at: c.checked_at, cached: true } : { ok: false, reason: c.info, checked_at: c.checked_at, cached: true });
    }
    let out: { ok: boolean; name?: string; reason?: string };
    try {
      const res = await fetch(`${BASE}/products/2000000000008`, { headers: { "X-API-Key": key }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) out = { ok: false, reason: `HTTP ${res.status}` };
      else {
        const r = fromApi((await res.json()) as ApiProduct);
        out = r.found ? { ok: true, name: r.name } : { ok: false, reason: "not_found" };
      }
    } catch (e) {
      out = { ok: false, reason: String((e as Error)?.message ?? e).slice(0, 100) };
    }
    await admin.rpc("jan_selftest_put", { p_ok: out.ok, p_info: out.ok ? out.name ?? "" : out.reason ?? "" });
    return json({ ...out, checked_at: new Date().toISOString(), cached: false });
  }

  // ログイン中の人だけ
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: u } = token ? await admin.auth.getUser(token) : { data: { user: null } };
  if (!u?.user) return json({ error: "unauthorized" }, 401);

  const code = String(body.code ?? "").trim();

  // みんなの辞書(ログイン中の人の権限で引く。辞書の決まり=2家庭以上の一致などは今まで通り)
  if (body.dict === true && /^[0-9]{8,14}$/.test(code)) {
    const userDb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY") ?? SECRET, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: d } = await userDb.rpc("barcode_lookup", { p_code: code });
    const r = Array.isArray(d) ? d[0] : null;
    if (r?.name) return json({ found: true, source: "dict", ...r });
  }

  if (!validJan(code)) return json({ found: false, reason: "invalid" } satisfies Result);
  if (isInstore(code)) return json({ found: false, reason: "instore" } satisfies Result);

  // 保存済みならそれを返す
  const { data: hit } = await admin.rpc("jan_cache_get", { p_code: code });
  const row = Array.isArray(hit) ? hit[0] : null;
  if (row) {
    return json(row.found
      ? { found: true, name: row.display_name ?? row.name, maker: row.maker ?? "", genre: row.genre ?? "" }
      : { found: false, reason: "not_found" });
  }

  const key = Deno.env.get("JAN_API_KEY");
  if (!key) return json({ found: false, reason: "no_key" } satisfies Result);

  const { data: ok } = await admin.rpc("jan_rate_ok", { p_user: u.user.id, p_limit: 20 });
  if (ok === false) return json({ found: false, reason: "rate_limited" } satisfies Result);

  let res: Response;
  try {
    res = await fetch(`${BASE}/products/${encodeURIComponent(code)}`, { headers: { "X-API-Key": key }, signal: AbortSignal.timeout(8000) });
  } catch {
    return json({ found: false, reason: "error" } satisfies Result);
  }
  if (res.ok) {
    const p = (await res.json()) as ApiProduct;
    const r = fromApi(p);
    if (r.found) await admin.rpc("jan_cache_put", { p_code: code, p_found: true, p_display_name: r.name, p_name: p.name ?? "", p_maker: r.maker, p_genre: r.genre });
    return json(r);
  }
  let errCode: string | undefined;
  try { errCode = (await res.json())?.error?.code; } catch { /* 本文なし */ }
  const r = fromApiError(res.status, errCode);
  if (r.found === false && r.reason === "not_found") {
    await admin.rpc("jan_cache_put", { p_code: code, p_found: false, p_display_name: null, p_name: null, p_maker: null, p_genre: null });
  }
  return json(r);
});
