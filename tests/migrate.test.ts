// Supabase → Cloudflare D1 のデータ移し(scripts/migrate/to-d1.ts)
import { test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { makeD1 } from "./d1-sqlite";
import { toSql } from "../scripts/migrate/to-d1";
import { handleApi } from "../cloudflare/server/api";

const U1 = "11111111-1111-1111-1111-111111111111", U2 = "22222222-2222-2222-2222-222222222222";
const H = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", I = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const T = "2026-12-01T03:04:05.123456+00:00";
// Postgres の json_agg が返す形をまねる
const dump = {
  exported_at: T,
  users: [
    { id: U1, email: "kazu@example.com", password_hash: bcrypt.hashSync("kazu-pass", 10), display_name: "かず", created_at: T, last_sign_in_at: null },
    { id: U2, email: "fam@example.com", password_hash: bcrypt.hashSync("fam-pass", 10), display_name: "", created_at: T, last_sign_in_at: T },
  ],
  households: [{ id: H, name: "わが家", invite_code: "K7QM2XPA9HTW", categories: [{ id: "veg", name: "野菜", icon: "🥬" }], created_at: T,
    check_intervals: { fridge: 10 }, check_log: {}, places: ["キッチン"] }],
  household_members: [{ household_id: H, user_id: U1, display_name: "かず", role: "owner", joined_at: T }, { household_id: H, user_id: U2, display_name: "家族", role: "member", joined_at: T }],
  items: [{ id: I, household_id: H, name: "醤油 'こいくち'", cat: "season", store: "room", type: "shomi", date: "2026-12-31", est: null, qty: 1.5, unit: "本",
    memo: "", opened: true, opened_at: "2026-12-02", code: null, created_by: U1, created_at: T, updated_at: T, frozen_at: null, frozen_days: null,
    thawed_at: null, checked_at: null, low_at: null, kind: "food", place: null, due: "2026-12-31", pack_size: null, pack_unit: null, low_qty: null }],
  barcodes: [{ household_id: H, code: "4901234567894", name: "森永 焼プリン", cat: "snack", store: "fridge", type: "shomi", unit: "個", est: 3, updated_at: T, kind: "food", place: null, pack_size: null, pack_unit: null, low_qty: null }],
  household_recipes: [{ id: "cccccccc-cccc-cccc-cccc-cccccccccccc", household_id: H, name: "親子丼", emoji: "🍳", need: ["鶏肉", "卵"], opt: [], memo: "", created_by: U1, created_at: T, updated_at: T }],
  shopping_items: [{ id: "dddddddd-dddd-dddd-dddd-dddddddddddd", household_id: H, name: "牛乳", cat: "dairy", note: "", checked: false, source: "low", source_note: "", item_id: I, created_by: U2, created_at: T }],
  push_subscriptions: [{ id: "eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee", user_id: U1, household_id: H, endpoint: "https://push/1", p256dh: "p", auth: "a", hour: 7, enabled: true, last_sent: "2026-12-07", created_at: T, device: "iPhone" }],
  cook_logs: [{ id: "ffffffff-ffff-ffff-ffff-ffffffffffff", household_id: H, recipe: "親子丼", amounts: { 醤油: "大さじ2" }, created_by: U1, created_at: T }],
  dict_entries: [{ household_id: H, code: "4900000000002", name: "カルビー ポテトチップス", kind: "food", cat: "snack", store: "room", type: "shomi", unit: "袋", created_by: U1, updated_at: T, pack_size: null, pack_unit: null }],
  app_config: [{ key: "vapid_public", value: "PUB" }, { key: "vapid_private", value: "PRIV" }],
  barcode_votes: [
    { code: "4901234567894", household_id: H, source: "home", name: "森永 焼プリン", kind: "food", cat: "snack", store: "fridge", type: "shomi", unit: "個", est: 3, updated_at: T, pack_size: null, pack_unit: null, created_at: T },
    { code: "4900000000002", household_id: H, source: "dict", name: "カルビー ポテトチップス", kind: "food", cat: "snack", store: "room", type: "shomi", unit: "袋", est: null, updated_at: T, pack_size: null, pack_unit: null, created_at: T },
  ],
  dict_contributors: [{ user_id: U1, invite_code: "ABCDEF1234", invited_by: null, is_admin: true, active: true, created_at: T }],
  app_owner: [{ id: true, user_id: U1 }],
  jan_cache: [{ code: "4901085141434", found: true, display_name: "カルビー ポテトチップス うすしお", name: "ポテトチップス", maker: "カルビー", genre: "菓子", fetched_at: T }],
  feature_days: [{ household_id: H, feature: "shopping", day: "2026-12-01" }],
  dict_overrides: [],
  dict_admin_log: [{ id: 5, at: T, code: "4900000000002", action: "edit", before: null, after: { code: "4900000000002", name: "x", hidden: false } }],
  dict_reports: [{ id: 3, code: "4900000000002", reporter: U2, shown_name: "x", suggest: "y", note: null, status: "done", created_at: T, resolved_at: T }],
};

test("Supabase のデータを D1 に移せる(パスワードもそのまま)", async () => {
  const db = makeD1();
  const { sql, counts } = toSql(dump as never);
  assert.equal(counts.users, 2);
  db.raw.exec(sql);
  db.raw.exec(sql); // 2回やっても同じ
  const env = { DB: db };
  const call = async (path: string, body: unknown, cookie?: string) => {
    const r = await handleApi(new Request("http://localhost" + path, { method: "POST", headers: { "x-kaioki": "1", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }), env);
    return { j: await r.json() as { data: any; error: any }, cookie: r.headers.get("set-cookie")?.split(";")[0] }; // eslint-disable-line @typescript-eslint/no-explicit-any
  };
  const login = await call("/api/auth/login", { email: "kazu@example.com", password: "kazu-pass" });
  assert.ok(!login.j.error, JSON.stringify(login.j));
  const c = login.cookie!;
  const s = (await call("/api/auth/session", {}, c)).j.data.session;
  assert.equal(s.user.id, U1);
  assert.equal(s.user.user_metadata.display_name, "かず");
  const items = (await call("/api/db", { table: "items", op: "select", filters: [] }, c)).j.data;
  assert.equal(items[0].name, "醤油 'こいくち'");
  assert.equal(items[0].qty, 1.5);
  assert.equal(items[0].opened, true);
  assert.equal(items[0].created_at, "2026-12-01T03:04:05.123Z");
  const h = (await call("/api/db", { table: "households", op: "select", filters: [] }, c)).j.data[0];
  assert.deepEqual(h.places, ["キッチン"]);
  assert.equal((await call("/api/db", { table: "household_recipes", op: "select", filters: [] }, c)).j.data[0].need[1], "卵");
  assert.equal((await call("/api/rpc/am_i_app_owner", {}, c)).j.data, true);
  assert.equal((await call("/api/rpc/dict_status", {}, c)).j.data.role, "admin");
  assert.equal((await call("/api/rpc/barcode_lookup", { p_code: "4900000000002" }, c)).j.data[0].name, "カルビー ポテトチップス");
  assert.equal((await call("/api/fn/notify", { action: "pubkey" })).j.data.publicKey, "PUB");
  const log = (await call("/api/rpc/admin_dict_log", {}, c)).j.data;
  assert.equal(log[0].id, 5);
  assert.equal(log[0].after.hidden, false);
  // 家族も今のパスワードで入れる
  assert.ok(!(await call("/api/auth/login", { email: "fam@example.com", password: "fam-pass" })).j.error);
});
