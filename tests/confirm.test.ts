// 登録時のメール確認のテスト。メールは送らず、送る中身を横取りして確かめる
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./d1-sqlite";
import { handleApi } from "../cloudflare/server/api";
import { cleanup } from "../cloudflare/server/notify";
import type { Env } from "../cloudflare/server/env";

test("登録時のメール確認", async () => {
  const db = makeD1();
  const env: Env = { DB: db, RESEND_API_KEY: "test-key", APP_URL: "https://kaioki.example" };
  const sent: { to: string[]; subject: string; text: string }[] = [];
  const realFetch = globalThis.fetch;
  let mailOk = true;
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return new Response("{}", { status: mailOk ? 200 : 500 });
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
    const linkOf = (i: number) => sent[i].text.match(/https:\/\/kaioki\.example\/confirm\?next=([^#\s]+)#([\w-]+)/);

    // 前からいる人(確認済み)は、そのままログインできる
    const old = await req(null, "/api/auth/signup", { email: "old@example.com", password: "old-pass" }, { DB: db });
    assert.ok(old.cookie);
    assert.ok((await req(null, "/api/auth/login", { email: "old@example.com", password: "old-pass" })).cookie);

    // 登録:ログインせず、確認メールを送る
    const su = await req(null, "/api/auth/signup", { email: "New@Example.com", password: "pass-1", display_name: "N", next: "/?invite=ABCD1234" });
    assert.equal(su.status, 200, JSON.stringify(su.error));
    assert.deepEqual(su.data, { confirm: true });
    assert.equal(su.cookie, null);
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ["new@example.com"]);
    let m = linkOf(0);
    assert.ok(m, sent[0].text);
    assert.equal(decodeURIComponent(m![1]), "/?invite=ABCD1234", "招待の合言葉はリンクにのせる");

    // 確認前はログインできない(パスワードが違えば、確認のことは言わない)
    const li = await req(null, "/api/auth/login", { email: "new@example.com", password: "pass-1" });
    assert.equal(li.error?.message, "Email not confirmed");
    assert.equal(li.cookie, null);
    assert.equal((await req(null, "/api/auth/login", { email: "new@example.com", password: "nope" })).error?.message, "Invalid login credentials");

    // 送りなおし:パスワードが違えば送らない。合っていれば送り、前のリンクは使えなくなる
    assert.equal((await req(null, "/api/auth/confirm/resend", { email: "new@example.com", password: "nope" })).status, 400);
    assert.equal(sent.length, 1);
    assert.equal((await req(null, "/api/auth/confirm/resend", { email: "new@example.com", password: "pass-1", next: "https://evil.example/" })).status, 200);
    assert.equal(sent.length, 2);
    m = linkOf(1);
    assert.equal(decodeURIComponent(m![1]), "/", "決まった形でない行き先は / にする");
    const oldToken = linkOf(0)![2];
    assert.equal((await req(null, "/api/auth/confirm", { token: oldToken })).error?.code, "confirm_invalid");

    // リンクを開く:確認済みになり、ログインする
    const ok = await req(null, "/api/auth/confirm", { token: m![2] });
    assert.equal(ok.status, 200, JSON.stringify(ok.error));
    assert.ok(ok.cookie);
    assert.equal((await req(ok.cookie, "/api/auth/session")).data.session.user.email, "new@example.com");
    assert.ok((await req(null, "/api/auth/login", { email: "new@example.com", password: "pass-1" })).cookie);
    assert.equal((await req(null, "/api/auth/confirm", { token: m![2] })).status, 400, "同じリンクは2回使えない");
    assert.equal((await req(null, "/api/auth/signup", { email: "new@example.com", password: "xxxxxx" })).error?.message, "User already registered");

    // 確認前に別の人が同じメールで登録しても、本人があとから登録しなおせる(上書き)
    await req(null, "/api/auth/signup", { email: "q@example.com", password: "someone-else" });
    const again = await req(null, "/api/auth/signup", { email: "q@example.com", password: "real-owner", display_name: "Q" });
    assert.deepEqual(again.data, { confirm: true });
    const qt = linkOf(sent.length - 1)![2];
    assert.ok((await req(null, "/api/auth/confirm", { token: qt })).cookie);
    assert.equal((await req(null, "/api/auth/login", { email: "q@example.com", password: "someone-else" })).status, 400);
    assert.ok((await req(null, "/api/auth/login", { email: "q@example.com", password: "real-owner" })).cookie);
    assert.equal((db.raw.prepare("select count(*) n from users where email = 'q@example.com'").get() as { n: number }).n, 1);

    // 同じメールには1時間に3回まで
    for (let i = 0; i < 2; i++) await req(null, "/api/auth/signup", { email: "r@example.com", password: "xxxxxx" });
    assert.equal((await req(null, "/api/auth/confirm/resend", { email: "r@example.com", password: "xxxxxx" })).status, 200);
    assert.equal((await req(null, "/api/auth/confirm/resend", { email: "r@example.com", password: "xxxxxx" })).status, 429);

    // パスワードを再設定できた人(メールを受け取れる人)は、確認もすんだことにする
    await req(null, "/api/auth/recover", { email: "r@example.com" }).catch(() => {});
    db.raw.prepare("delete from auth_attempts").run();
    await req(null, "/api/auth/recover", { email: "r@example.com" });
    const rt = sent[sent.length - 1].text.match(/reset#([\w-]+)/)![1];
    assert.ok((await req(null, "/api/auth/reset", { token: rt, password: "new-pass" })).cookie);
    assert.ok((await req(null, "/api/auth/login", { email: "r@example.com", password: "new-pass" })).cookie);

    // メールを送れなかった登録は残さない
    mailOk = false;
    assert.equal((await req(null, "/api/auth/signup", { email: "f@example.com", password: "xxxxxx" })).status, 502);
    assert.equal((db.raw.prepare("select count(*) n from users where email = 'f@example.com'").get() as { n: number }).n, 0);
    mailOk = true;

    // 7日たっても確認されない登録は、おそうじで消える(確認済みの人は消えない)
    await req(null, "/api/auth/signup", { email: "z@example.com", password: "xxxxxx" });
    db.raw.prepare("update users set created_at = ? where email = 'z@example.com'").run(new Date(Date.now() - 8 * 86400_000).toISOString());
    db.raw.prepare("update users set created_at = ? where email = 'old@example.com'").run(new Date(Date.now() - 8 * 86400_000).toISOString());
    await cleanup(db);
    assert.equal((db.raw.prepare("select count(*) n from users where email = 'z@example.com'").get() as { n: number }).n, 0);
    assert.equal((db.raw.prepare("select count(*) n from users where email = 'old@example.com'").get() as { n: number }).n, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});
