// 読み取って名前が出た割合・商品情報APIを使わない設定のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./d1-sqlite";
import { janLookup, janSelftest } from "../cloudflare/server/jan";
import { runRpc } from "../cloudflare/server/rpc";
import type { Env } from "../cloudflare/server/env";
import type { Session } from "../cloudflare/server/auth";

test("名前が出た割合と、APIを使わない設定", async () => {
  const db = makeD1();
  const env: Env = { DB: db, JAN_API_KEY: "k" };
  const s: Session = { sid: "s", aal: "aal1", created_at: "", user: { id: "u1", email: "", display_name: "", created_at: "" } };
  db.raw.prepare("insert into users (id, email, password_hash) values ('u1', 'a@example.com', 'x')").run();
  db.raw.prepare("insert into households (id, name, invite_code) values ('h1', 'h', 'c')").run();
  db.raw.prepare("insert into household_members (household_id, user_id, display_name) values ('h1', 'u1', 'a')").run();
  db.raw.prepare("insert into barcode_votes (code, household_id, source, name, nkey, kind, cat, store, type, unit) values ('4901234567894', 'h1', 'dict', '牛乳', '牛乳', 'food', 'dairy', 'fridge', 'shomi', '本')").run();
  const counts = () => Object.fromEntries((db.raw.prepare("select result, n from scan_days").all() as { result: string; n: number }[]).map((r) => [r.result, r.n]));
  const realFetch = globalThis.fetch;
  let calls = 0;
  let status = 200;
  globalThis.fetch = (async () => {
    calls++;
    return new Response(JSON.stringify(status === 200 ? { displayName: "カルビー ポテトチップス", name: "ポテトチップス", maker: "カルビー", genre: "菓子" } : {}), { status });
  }) as typeof fetch;
  try {
    const look = (code: string, count: boolean, e = env) => janLookup(e, s, { code, dict: true, count });
    assert.equal((await look("4901234567894", true)).source, "dict");
    assert.equal((await look("4901085141434", true)).found, true);
    assert.deepEqual(counts(), { dict: 1, api: 1 });
    await look("4901085141434", false);
    await look("2112345678900", true); // お店独自の番号
    status = 500;
    await look("4902102072618", true); // 通信の失敗
    assert.deepEqual(counts(), { dict: 1, api: 1 }, "辞書づくり・お店の番号・失敗は数えない");

    // 使わない設定:保存済みの結果も使わず、外にも聞かない。辞書は使える
    const off = { ...env, JAN_API: "off" };
    const before = calls;
    assert.equal((await look("4901085141434", true, off)).found, false);
    assert.equal((await look("4901234567894", true, off)).found, true);
    assert.equal((await janSelftest(off, true) as { off?: boolean }).off, true);
    assert.equal(calls, before);
    assert.deepEqual(counts(), { dict: 2, api: 1, none: 1 });

    // 管理者用のまとめ:件数と、APIの名前と同じ協力者の登録の数
    db.raw.prepare("insert into app_owner (user_id) values ('u1')").run();
    db.raw.prepare("insert into barcode_votes (code, household_id, source, name, nkey, kind, cat, store, type, unit) values ('4901085141434', 'h1', 'dict', 'x', 'カルビーポテトチップス', 'food', 'snack', 'room', 'shomi', '袋')").run();
    const st = await runRpc(db, s, "admin_stats", {}) as { scans30: unknown; dict_same_api: number };
    assert.deepEqual(st.scans30, { dict: 2, api: 1, none: 1 });
    assert.equal(st.dict_same_api, 1);

    // 表がなくても検索は止まらない
    db.raw.exec("drop table scan_days");
    assert.equal((await look("4901234567894", true)).found, true);
  } finally { globalThis.fetch = realFetch; }
});
