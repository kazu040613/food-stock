// アプリ側のつなぎ部品(lib/backend.ts)が、サーバーと正しくやりとりできるか
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeD1 } from "./d1-sqlite";
import { handleApi } from "../cloudflare/server/api";

test("アプリ側のつなぎ部品(ログイン・読み書き・1件だけ)", async () => {
  const env = { DB: makeD1() };
  let cookie = "";
  globalThis.fetch = (async (path: string, init: RequestInit) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set("cookie", cookie);
    const res = await handleApi(new Request("http://localhost" + path, { ...init, headers }), env);
    const sc = res.headers.get("set-cookie");
    if (sc) cookie = sc.split(";")[0];
    return res;
  }) as typeof fetch;
  const { api } = await import("../lib/backend");

  const events: string[] = [];
  api.auth.onAuthStateChange((ev) => events.push(ev));
  assert.equal((await api.auth.getSession()).data.session, null);
  const su = await api.auth.signUp({ email: "t@example.com", password: "secret1", options: { data: { display_name: "たろう" } } });
  assert.equal(su.error, null);
  assert.equal(su.data.session?.user.user_metadata.display_name, "たろう");
  assert.deepEqual(events, ["SIGNED_IN"]);
  assert.equal((await api.auth.getSession()).data.session?.user.email, "t@example.com");

  const { data: hid } = await api.rpc<string>("create_household", { p_name: "家", p_display_name: "たろう" });
  const h = await api.from("households").select("id,name").eq("id", hid).single();
  assert.deepEqual(h.data, { id: hid, name: "家" });
  const none = await api.from("items").select("*").eq("household_id", hid).maybeSingle();
  assert.equal(none.data, null);
  assert.equal(none.error, null);
  assert.equal((await api.from("items").select("*").eq("household_id", hid).single()).error?.code, "PGRST116");

  const ins = await api.from("items").insert({ household_id: hid, name: "牛乳", qty: 1 }).select("id");
  assert.equal(ins.error, null);
  const id = (ins.data as { id: string }[])[0].id;
  const up = await api.from("items").update({ qty: 0.5 }).eq("id", id).select("id,qty");
  assert.deepEqual(up.data, [{ id, qty: 0.5 }]);
  const del = await api.from("items").delete().in("id", [id]);
  assert.equal(del.error, null);
  assert.equal((await api.from("items").select("*").eq("household_id", hid)).data.length, 0);
  assert.equal((await api.from("nope").select("*")).error?.code, "42P01");

  const fs = await api.auth.mfa.listFactors();
  assert.deepEqual(fs.data?.totp, []);
  assert.equal((await api.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel, "aal1");

  await api.auth.signOut();
  assert.equal((await api.auth.getSession()).data.session, null);
  assert.equal((await api.from("items").select("*")).error?.message, "unauthorized");
  assert.deepEqual(events, ["SIGNED_IN", "SIGNED_OUT"]);
  const bad = await api.auth.signInWithPassword({ email: "t@example.com", password: "wrong" });
  assert.equal(bad.error?.message, "Invalid login credentials");
  const good = await api.auth.signInWithPassword({ email: "t@example.com", password: "secret1" });
  assert.equal(good.data.session?.user.email, "t@example.com");
});
