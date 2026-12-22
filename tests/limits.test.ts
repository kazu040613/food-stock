// 登録・再設定の回数の制限(接続元ごと・全体)のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./d1-sqlite";
import { handleApi } from "../cloudflare/server/api";
import { ipKey } from "../cloudflare/server/auth";
import type { Env } from "../cloudflare/server/env";

test("登録・再設定の回数の制限", async () => {
  const db = makeD1();
  const env: Env = { DB: db, RESEND_API_KEY: "test-key", APP_URL: "https://kaioki.example" };
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async () => new Response("{}")) as typeof fetch;
  try {
    const post = async (path: string, ip: string, body: unknown) => (await handleApi(new Request("http://localhost" + path, {
      method: "POST", headers: { "content-type": "application/json", "x-kaioki": "1", "cf-connecting-ip": ip }, body: JSON.stringify(body),
    }), env)).status;
    const signup = (i: number, ip: string) => post("/api/auth/signup", ip, { email: `u${i}@example.com`, password: "secret1" });

    for (let i = 0; i < 10; i++) assert.equal(await signup(i, "192.0.2.1"), 200);
    assert.equal(await signup(10, "192.0.2.1"), 429, "同じ接続元は11回目で止まる");
    assert.equal(await signup(11, "192.0.2.2"), 200, "ほかの人は登録できる");
    assert.equal(await post("/api/auth/recover", "192.0.2.1", { email: "u0@example.com" }), 200, "再設定は別に数える");

    // IPアドレスそのものは残さない
    assert.equal((db.raw.prepare("select count(*) n from auth_attempts where k like '%192.0.2%'").get() as { n: number }).n, 0);

    // 全体の上限(1時間200)に届いても、再設定のメールは送れる
    const ins = db.raw.prepare("insert into auth_attempts (k) values (?)");
    for (let i = 0; i < 200; i++) { ins.run("signup"); ins.run("mail:confirm"); }
    assert.equal(await signup(12, "192.0.2.3"), 429);
    assert.equal(await post("/api/auth/recover", "192.0.2.3", { email: "u1@example.com" }), 200);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("IPv6 は /64 でまとめる", async () => {
  assert.equal(await ipKey("2001:db8:0:1::5"), await ipKey("2001:0db8:0000:0001:aaaa:bbbb:cccc:dddd"));
  assert.notEqual(await ipKey("2001:db8:0:1::5"), await ipKey("2001:db8:0:2::5"));
  assert.equal(await ipKey(null), "");
});
