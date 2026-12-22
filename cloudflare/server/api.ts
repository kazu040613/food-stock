// /api/... の入り口。画面(Next.js)より先にここで受ける
import type { Env } from "./env";
import * as auth from "./auth";
import { runQuery, type Query } from "./rest";
import { appHealth, runRpc } from "./rpc";
import { janLookup, janSelftest } from "./jan";
import { getKeys, sendTest } from "./notify";
import { ApiError, json } from "./util";

const ok = (data: unknown, headers?: Record<string, string>) => json({ data }, 200, headers);
const fail = (e: unknown) => {
  if (e instanceof ApiError) return json({ error: { message: e.message, code: e.code ?? null, hint: e.hint ?? null } }, e.status);
  const msg = String((e as Error)?.message ?? e);
  // 決まり(CHECK など)に合わない値:利用者の入力ミスなので 400
  if (/constraint failed/i.test(msg)) return json({ error: { message: msg.replace(/^.*?(\w+ constraint failed)/i, "$1").slice(0, 200), code: "23514" } }, 400);
  console.error("api error", e);
  return json({ error: { message: "server error", code: "500" } }, 500);
};
const unauthorized = () => json({ error: { message: "unauthorized", code: "401" } }, 401);

async function body(req: Request): Promise<Record<string, unknown>> {
  if (req.method !== "POST") return {};
  const t = await req.text();
  if (t.length > 1_000_000) throw new ApiError("too large", 413);
  try { return t ? JSON.parse(t) : {}; } catch { throw new ApiError("bad json", 400); }
}

export async function handleApi(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const db = env.DB;
  const ip = req.headers.get("cf-connecting-ip"); // Cloudflare が付ける接続元(利用者は書き換えられない)
  const secure = url.protocol === "https:";
  try {
    // 他のサイトからの書き込みを断る(アプリは必ずこの印を付けて送る)
    if (req.method === "POST" && req.headers.get("x-kaioki") !== "1") throw new ApiError("forbidden", 403);
    if (req.method !== "POST" && req.method !== "GET") throw new ApiError("method", 405);
    const b = await body(req);

    /* ----- ログインなしで使えるもの ----- */
    if (path === "/api/auth/signup") {
      const token = await auth.signUp(env, String(b.email ?? ""), String(b.password ?? ""), String(b.display_name ?? ""), env.APP_URL || url.origin, auth.safeNext(b.next), ip);
      // メールの確認が必要なときは、まだログインしない
      if (!token) return ok({ confirm: true });
      return ok(null, { "set-cookie": auth.sessionCookie(token, secure) });
    }
    if (path === "/api/auth/confirm/resend") {
      await auth.resendConfirm(env, String(b.email ?? ""), String(b.password ?? ""), env.APP_URL || url.origin, auth.safeNext(b.next));
      return ok(null);
    }
    if (path === "/api/auth/confirm") {
      const token = await auth.confirmEmail(db, String(b.token ?? ""));
      return ok(null, { "set-cookie": auth.sessionCookie(token, secure) });
    }
    if (path === "/api/auth/login") {
      const token = await auth.signIn(db, String(b.email ?? ""), String(b.password ?? ""));
      return ok(null, { "set-cookie": auth.sessionCookie(token, secure) });
    }
    if (path === "/api/auth/recover") {
      await auth.requestReset(env, String(b.email ?? ""), env.APP_URL || url.origin, ip);
      return ok(null);
    }
    if (path === "/api/auth/reset/check") return ok({ valid: await auth.checkReset(db, String(b.token ?? "")) });
    if (path === "/api/auth/reset") {
      const token = await auth.resetPassword(db, String(b.token ?? ""), String(b.password ?? ""));
      return ok(null, { "set-cookie": auth.sessionCookie(token, secure) });
    }
    if (path === "/api/fn/notify" && b.action === "pubkey") return ok({ publicKey: (await getKeys(db)).publicKey });
    if (path === "/api/fn/notify" && b.action === "health") {
      const cfg = await db.prepare("select 1 from app_config where key = 'vapid_public'").first();
      return ok({ ok: true, ...(await appHealth(db)), vapid: Boolean(cfg) });
    }
    if (path === "/api/fn/jan" && b.selftest === true) return ok(await janSelftest(env, b.force === true));

    /* ----- ここから下はログインが必要 ----- */
    const s = await auth.getSession(db, req);
    if (path === "/api/auth/session") {
      if (!s) return json({ data: { session: null } }, 200, { "set-cookie": auth.sessionCookie(null, secure) });
      return ok({ session: auth.publicSession(s) });
    }
    if (!s) return unauthorized();

    switch (path) {
      case "/api/auth/logout":
        await auth.signOut(db, s);
        return ok(null, { "set-cookie": auth.sessionCookie(null, secure) });
      case "/api/auth/mfa/factors": return ok(await auth.listFactors(db, s));
      case "/api/auth/mfa/aal": return ok(await auth.aal(db, s));
      case "/api/auth/mfa/enroll": return ok(await auth.enroll(db, s, String(b.friendlyName ?? ""), String(b.issuer ?? "かいおき")));
      case "/api/auth/mfa/verify": await auth.verify(db, s, String(b.factorId ?? ""), String(b.code ?? "")); return ok(null);
      case "/api/auth/mfa/unenroll": await auth.unenroll(db, s, String(b.factorId ?? "")); return ok(null);
      case "/api/db": return json(await runQuery(db, s, b as unknown as Query));
      case "/api/rev": {
        const { results } = await db.prepare(
          "select h.id, h.rev from households h join household_members m on m.household_id = h.id where m.user_id = ?",
        ).bind(s.user.id).all<{ id: string; rev: number }>();
        return ok(Object.fromEntries(results.map((r) => [r.id, r.rev])));
      }
      case "/api/fn/jan": return ok(await janLookup(env, s, b));
      case "/api/fn/notify":
        if (b.action === "test") return ok(await sendTest(db, s));
        throw new ApiError("unknown action", 400);
    }
    if (path.startsWith("/api/rpc/")) {
      const name = path.slice("/api/rpc/".length);
      const res = await runRpc(db, s, name, b);
      // アカウントを消したら、このスマホのログインも消す
      return ok(res, name === "delete_my_account" ? { "set-cookie": auth.sessionCookie(null, secure) } : undefined);
    }
    throw new ApiError("not found", 404);
  } catch (e) {
    return fail(e);
  }
}
