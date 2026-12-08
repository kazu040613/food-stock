// パスワードの再設定(メールのリンク)のテスト。メールは送らず、送る中身を横取りして確かめる
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./d1-sqlite";
import { handleApi } from "../cloudflare/server/api";
import type { Env } from "../cloudflare/server/env";

test("パスワードの再設定", async () => {
  const db = makeD1();
  const env: Env = { DB: db, RESEND_API_KEY: "test-key", APP_URL: "https://kaioki.example" };
  const sent: { to: string[]; subject: string; text: string; auth: string }[] = [];
  const realFetch = globalThis.fetch;
  let mailOk = true;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    assert.equal(url, "https://api.resend.com/emails");
    sent.push({ ...JSON.parse(String(init.body)), auth: (init.headers as Record<string, string>).authorization });
    return new Response(mailOk ? "{}" : "{\"message\":\"bad\"}", { status: mailOk ? 200 : 500 });
  }) as typeof fetch;
  try {
    const req = async (cookie: string | null, path: string, body?: unknown, e: Env = env) => {
      const res = await handleApi(new Request("http://localhost" + path, {
        method: "POST", headers: { "content-type": "application/json", "x-kaioki": "1", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body ?? {}),
      }), e);
      const j = await res.json() as { data?: any; error?: any }; // eslint-disable-line @typescript-eslint/no-explicit-any
      const sc = res.headers.get("set-cookie");
      return { status: res.status, data: j.data ?? null, error: j.error ?? null, cookie: sc ? sc.split(";")[0] : null };
    };
    // 確認メールなしで登録しておく(キーなし)
    const su = await req(null, "/api/auth/signup", { email: "r@example.com", password: "old-pass", display_name: "R" }, { DB: db });
    const other = await req(null, "/api/auth/login", { email: "r@example.com", password: "old-pass" });
    assert.ok(su.cookie && other.cookie);

    // メールの準備ができていないときは、はっきり断る
    const noKey = await req(null, "/api/auth/recover", { email: "r@example.com" }, { DB: db });
    assert.equal(noKey.status, 503);
    assert.equal(sent.length, 0);

    // 登録のないメール:同じ返事・メールは送らない
    const none = await req(null, "/api/auth/recover", { email: "nobody@example.com" });
    assert.equal(none.status, 200);
    assert.equal(sent.length, 0);

    // 登録のあるメール:リンクを送る
    const r1 = await req(null, "/api/auth/recover", { email: "R@Example.com " });
    assert.equal(r1.status, 200, JSON.stringify(r1.error));
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ["r@example.com"]);
    assert.equal(sent[0].auth, "Bearer test-key");
    const m = sent[0].text.match(/https:\/\/kaioki\.example\/reset#([\w-]+)/);
    assert.ok(m, sent[0].text);
    const token1 = m![1];
    assert.equal((await req(null, "/api/auth/reset/check", { token: token1 })).data.valid, true);
    assert.equal((await req(null, "/api/auth/reset/check", { token: "nope" })).data.valid, false);
    const stored = db.raw.prepare("select id from password_resets").all() as { id: string }[];
    assert.equal(stored.length, 1);
    assert.notEqual(stored[0].id, token1, "合言葉そのものは保存しない");

    // もう一度送ると、前のリンクは使えなくなる
    await req(null, "/api/auth/recover", { email: "r@example.com" });
    const token2 = sent[1].text.match(/reset#([\w-]+)/)![1];
    assert.equal((await req(null, "/api/auth/reset/check", { token: token1 })).data.valid, false);

    // 短いパスワードは断る(リンクは使ったことにならない)
    assert.equal((await req(null, "/api/auth/reset", { token: token2, password: "123" })).status, 422);
    assert.equal((await req(null, "/api/auth/reset/check", { token: token2 })).data.valid, true);

    // 新しいパスワードにする → この端末はログイン・ほかの端末はログアウト
    const done = await req(null, "/api/auth/reset", { token: token2, password: "new-pass" });
    assert.equal(done.status, 200, JSON.stringify(done.error));
    assert.ok(done.cookie);
    assert.equal((await req(done.cookie, "/api/auth/session")).data.session.user.email, "r@example.com");
    assert.equal((await req(su.cookie, "/api/auth/session")).data.session, null);
    assert.equal((await req(other.cookie, "/api/auth/session")).data.session, null);
    assert.equal((await req(null, "/api/auth/login", { email: "r@example.com", password: "old-pass" })).status, 400);
    assert.ok((await req(null, "/api/auth/login", { email: "r@example.com", password: "new-pass" })).cookie);

    // 同じリンクは2回使えない
    const again = await req(null, "/api/auth/reset", { token: token2, password: "another" });
    assert.equal(again.status, 400);
    assert.equal(again.error.code, "reset_invalid");

    // 期限切れのリンクは使えない
    await req(null, "/api/auth/recover", { email: "r@example.com" });
    const token3 = sent[2].text.match(/reset#([\w-]+)/)![1];
    db.raw.prepare("update password_resets set expires_at = ?").run(new Date(Date.now() - 1000).toISOString());
    assert.equal((await req(null, "/api/auth/reset", { token: token3, password: "another" })).status, 400);

    // 同じメールには1時間に3回まで
    assert.equal((await req(null, "/api/auth/recover", { email: "r@example.com" })).status, 429);
    assert.equal(sent.length, 3);

    // 送信に失敗したら知らせる
    mailOk = false;
    await req(null, "/api/auth/signup", { email: "s@example.com", password: "xxxxxx" }, { DB: db });
    assert.equal((await req(null, "/api/auth/recover", { email: "s@example.com" })).status, 502);
  } finally {
    globalThis.fetch = realFetch;
  }
});
