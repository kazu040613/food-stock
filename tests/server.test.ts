// サーバー(Cloudflare 版)のテスト:前の Supabase のデータベースのテストと同じことを、/api を通して確かめる
// 権限(他の家は見えない)・招待・辞書・管理者用ページ・2段階認証・アカウント削除
import { test } from "node:test";
import assert from "node:assert/strict";
import bcrypt from "bcryptjs";
import { makeD1 } from "./d1-sqlite";
import { handleApi } from "../cloudflare/server/api";
import { totpAt } from "../cloudflare/server/auth";
import type { Env } from "../cloudflare/server/env";

test("サーバー(権限・辞書・招待・2段階認証・アカウント削除)", { timeout: 120_000 }, async () => {
  const db = makeD1();
  const env: Env = { DB: db };
  const raw = db.raw;
  let pass = 0;
  const fails: string[] = [];
  const ok = (name: string, cond: unknown, extra: unknown = "") => { if (cond) pass++; else fails.push(`${name} ${typeof extra === "string" ? extra : JSON.stringify(extra)}`); };

  type R = { status: number; data: any; error: any; cookie: string | null }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const req = async (cookie: string | null, path: string, body?: unknown, headers: Record<string, string> = { "x-kaioki": "1" }): Promise<R> => {
    const res = await handleApi(new Request("http://localhost" + path, {
      method: "POST", headers: { "content-type": "application/json", ...headers, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body ?? {}),
    }), env);
    const j = await res.json() as { data?: unknown; error?: unknown };
    const sc = res.headers.get("set-cookie");
    return { status: res.status, data: j.data ?? null, error: j.error ?? null, cookie: sc ? sc.split(";")[0] : null };
  };
  const signup = async (email: string, name: string) => {
    const r = await req(null, "/api/auth/signup", { email, password: "password-" + name, display_name: name });
    assert.ok(r.cookie, "signup " + email + " " + JSON.stringify(r.error));
    const s = await req(r.cookie, "/api/auth/session");
    return { cookie: r.cookie!, id: s.data.session.user.id as string };
  };
  const U = {
    A: await signup("a@example.com", "かず"), A2: await signup("a2@example.com", "家族"), B: await signup("b@example.com", "B"),
    C: await signup("c@example.com", "C"), X: await signup("x@example.com", "X"),
  };
  type Who = keyof typeof U;
  const rpc = (u: Who | null, name: string, args: Record<string, unknown> = {}) => req(u ? U[u].cookie : null, "/api/rpc/" + name, args);
  const q = (u: Who, body: Record<string, unknown>) => req(U[u].cookie, "/api/db", { filters: [], ...body });
  const sel = (u: Who, table: string, filters: unknown[] = []) => q(u, { table, op: "select", columns: "*", filters }).then((r) => r.data as any[]); // eslint-disable-line @typescript-eslint/no-explicit-any
  const ins = (u: Who, table: string, values: unknown) => q(u, { table, op: "insert", values, columns: null });
  const fail = async (name: string, p: Promise<R>) => { const r = await p; ok(name, r.error, r); };

  // --- ログイン
  ok("同じメールでは登録できない", (await req(null, "/api/auth/signup", { email: "A@example.com", password: "xxxxxx" })).error?.message.includes("already"));
  ok("短いパスワードは断る", (await req(null, "/api/auth/signup", { email: "z@example.com", password: "12345" })).error?.message.includes("at least"));
  ok("パスワードが違うとログインできない", (await req(null, "/api/auth/login", { email: "a@example.com", password: "nope" })).error?.message === "Invalid login credentials");
  const login = await req(null, "/api/auth/login", { email: "A@Example.com", password: "password-かず" });
  ok("大文字のメールでもログインできる", login.cookie && login.data === null);
  ok("ログインなしはデータを読めない", (await req(null, "/api/db", { table: "items", op: "select", filters: [] })).status === 401);
  ok("印のない書き込みは断る(他のサイトから)", (await req(U.A.cookie, "/api/db", { table: "items", op: "select" }, {})).status === 403);
  // Supabase から移した bcrypt のパスワードでログインでき、新しい形式に作り直される
  raw.prepare("update users set password_hash = ? where id = ?").run(bcrypt.hashSync("old-password", 10), U.X.id);
  const old = await req(null, "/api/auth/login", { email: "x@example.com", password: "old-password" });
  ok("前の(bcrypt)パスワードでログインできる", old.cookie, old.error);
  ok("ログインしたら新しい形式に作り直す", String((raw.prepare("select password_hash h from users where id = ?").get(U.X.id) as { h: string }).h).startsWith("pbkdf2$"));
  ok("作り直したあともログインできる", (await req(null, "/api/auth/login", { email: "x@example.com", password: "old-password" })).cookie);

  // --- 世帯
  const ha = (await rpc("A", "create_household", { p_name: "わが家", p_display_name: "かず" })).data as string;
  const hb = (await rpc("B", "create_household", { p_name: "辞書づくり", p_display_name: "B" })).data as string;
  const hc = (await rpc("C", "create_household", { p_name: "Cの家", p_display_name: "C" })).data as string;
  const hx = (await rpc("X", "create_household", { p_name: "X家", p_display_name: "X" })).data as string;
  ok("世帯を作れる", [ha, hb, hc, hx].every((x) => typeof x === "string" && x.length === 36));
  // 持ち主・辞書の管理者(本番は Supabase から移す)
  raw.prepare("insert into app_owner (id, user_id) values (1, ?)").run(U.A.id);
  raw.prepare("insert into dict_contributors (user_id, invite_code, is_admin) values (?, 'ADMIN00001', 1)").run(U.A.id);

  const code = (await sel("A", "households"))[0].invite_code as string;
  ok("招待コードは12文字", /^[A-Z2-9]{12}$/.test(code), code);
  const shown = `${code.slice(0, 4)}-${code.slice(4, 8)}-${code.slice(8)}`.toLowerCase();
  ok("家族が参加できる(ハイフン・小文字でもOK)", (await rpc("A2", "join_household", { p_code: "https://x/?invite=" + shown, p_display_name: "家族" })).data === ha);
  ok("家族は世帯を見られる", (await sel("A2", "households")).length === 1);
  await fail("不正な招待コードで参加できない", rpc("X", "join_household", { p_code: "zzzz", p_display_name: "X" }));

  // --- 各テーブルの家庭分離
  const ins1 = await ins("A", "items", { household_id: ha, name: "醤油", cat: "season", qty: 2 });
  ok("在庫を入れられる", !ins1.error, ins1.error);
  await ins("A", "shopping_items", { household_id: ha, name: "牛乳" });
  await ins("A", "household_recipes", { household_id: ha, name: "親子丼", need: ["鶏肉"] });
  await ins("A", "cook_logs", { household_id: ha, recipe: "親子丼", amounts: { 醤油: "大さじ2" } });
  await ins("A", "barcodes", { household_id: ha, code: "4901234567894", name: "森永 焼プリン", cat: "snack", unit: "個", place: "冷蔵庫" });
  await ins("A", "push_subscriptions", { household_id: ha, endpoint: "https://e/1", p256dh: "k", auth: "a" });
  for (const t of ["items", "shopping_items", "household_recipes", "cook_logs", "barcodes", "dict_entries", "push_subscriptions", "household_members"]) {
    const n = (await sel("X", t, [{ col: "household_id", op: "eq", val: ha }])).length;
    ok(`他人は ${t} を見られない`, n === 0, String(n));
  }
  ok("他人は households を見られない", (await sel("X", "households", [{ col: "id", op: "eq", val: ha }])).length === 0);
  const items = await sel("A2", "items");
  ok("家族は在庫を見られる", items.length === 1 && items[0].qty === 2 && items[0].opened === false, items);
  ok("レシピの材料は配列で返る", (await sel("A2", "household_recipes"))[0]?.need?.[0] === "鶏肉");
  ok("作った記録はJSONで返る", (await sel("A", "cook_logs"))[0]?.amounts?.醤油 === "大さじ2");
  ok("家族は他人のpush登録を見られない", (await sel("A2", "push_subscriptions")).length === 0);
  ok("自分のpush登録は見られる", (await sel("A", "push_subscriptions")).length === 1);
  await fail("他人の家庭に在庫を入れられない", ins("X", "items", { household_id: ha, name: "x" }));
  await fail("他人の家庭に辞書登録できない", ins("X", "dict_entries", { household_id: ha, code: "4900000000001", name: "x" }));
  const upd = await q("X", { table: "items", op: "update", values: { qty: 0 }, filters: [{ col: "household_id", op: "eq", val: ha }], columns: "id" });
  ok("他人は在庫を書き換えられない", upd.data?.length === 0, upd);
  const del = await q("X", { table: "items", op: "delete", filters: [{ col: "household_id", op: "eq", val: ha }], columns: "id" });
  ok("他人は在庫を消せない", del.data?.length === 0 && (await sel("A", "items")).length === 1);
  await fail("家庭を別の家に移せない", q("A", { table: "items", op: "update", values: { household_id: hx }, filters: [{ col: "household_id", op: "eq", val: ha }] }));
  await q("A", { table: "items", op: "update", values: { created_by: U.X.id }, filters: [{ col: "household_id", op: "eq", val: ha }] });
  ok("作成者は書き換えられない", (await sel("A", "items"))[0].created_by === U.A.id);
  await fail("知らない表は読めない", q("A", { table: "barcode_votes", op: "select" }));
  await fail("知らない表は読めない(設定)", q("A", { table: "app_config", op: "select" }));
  await fail("知らない列は使えない", q("A", { table: "items", op: "select", filters: [{ col: "1=1 or household_id", op: "eq", val: 1 }] }));
  await fail("世帯は直接作れない", q("A", { table: "households", op: "insert", values: { name: "x" } }));
  await fail("招待コードは直接書き換えられない", q("A", { table: "households", op: "update", values: { invite_code: "AAAA" }, filters: [{ col: "id", op: "eq", val: ha }] }));
  // --- 置き場所:食品(常温)と日用品は別の一覧。名前を変えるときは片方だけ
  await q("X", { table: "households", op: "update", values: { food_places: ["キッチン", "パントリー"] }, filters: [{ col: "id", op: "eq", val: hx }] });
  const hxRow = (await sel("X", "households"))[0];
  ok("食品の置き場所を保存できる", JSON.stringify(hxRow.food_places) === '["キッチン","パントリー"]' && JSON.stringify(hxRow.places) === "[]", hxRow);
  await ins("X", "items", [{ household_id: hx, name: "パスタ", store: "room", place: "キッチン" }, { household_id: hx, name: "洗剤", kind: "daily", store: "room", type: "none", place: "キッチン" }]);
  await q("X", { table: "items", op: "update", values: { place: "台所" }, filters: [{ col: "household_id", op: "eq", val: hx }, { col: "kind", op: "eq", val: "food" }, { col: "place", op: "eq", val: "キッチン" }] });
  const xItems = await sel("X", "items");
  ok("食品の置き場所の名前を変えても、日用品はそのまま", xItems.find((i) => i.name === "パスタ")?.place === "台所" && xItems.find((i) => i.name === "洗剤")?.place === "キッチン", xItems);
  await q("X", { table: "items", op: "delete", filters: [{ col: "household_id", op: "eq", val: hx }] });
  raw.prepare("delete from feature_days where household_id = ?").run(hx); // 利用のようすの数に入れない(テスト用の日用品)
  const memUpd = await q("A2", { table: "household_members", op: "update", values: { display_name: "のっとり" }, filters: [{ col: "user_id", op: "eq", val: U.A.id }], columns: "user_id" });
  ok("家族の表示名は書き換えられない", memUpd.data?.length === 0);
  const pushUp = await q("X", { table: "push_subscriptions", op: "upsert", values: { household_id: hx, endpoint: "https://e/1", p256dh: "kk", auth: "aa" }, onConflict: "endpoint" });
  ok("他人のpush登録を上書きできない", !pushUp.error && (raw.prepare("select user_id from push_subscriptions where endpoint='https://e/1'").get() as { user_id: string }).user_id === U.A.id);

  // --- 更新・upsert・in・is・並び順
  const iid = (await sel("A", "items"))[0].id;
  const u1 = await q("A", { table: "items", op: "update", values: { qty: 1.5, opened: true }, filters: [{ col: "id", op: "eq", val: iid }], columns: "id,qty" });
  ok("更新して結果(id,qty)を返す", u1.data?.[0]?.qty === 1.5 && Object.keys(u1.data[0]).join() === "id,qty", u1);
  ok("更新日時が進む", (await sel("A", "items"))[0].updated_at > items[0].updated_at);
  const up = await q("A", { table: "barcodes", op: "upsert", values: { household_id: ha, code: "4901234567894", name: "森永 焼プリン", cat: "snack" } });
  ok("upsert(同じバーコード)でも1件のまま・置き場所は残る", !up.error && (await sel("A", "barcodes")).length === 1 && (await sel("A", "barcodes"))[0].place === "冷蔵庫");
  await ins("A", "shopping_items", [{ household_id: ha, name: "卵" }, { household_id: ha, name: "パン" }]);
  const shop = await q("A", { table: "shopping_items", op: "select", order: [{ col: "name", asc: true }] });
  ok("まとめて入れられる・並べられる", shop.data.map((r: { name: string }) => r.name).join() === "パン,卵,牛乳", shop.data);
  const dIn = await q("A", { table: "shopping_items", op: "delete", filters: [{ col: "id", op: "in", val: shop.data.slice(0, 2).map((r: { id: string }) => r.id) }], columns: "id" });
  ok("in で消せる", dIn.data?.length === 2 && (await sel("A", "shopping_items")).length === 1);
  const isNull = await q("A", { table: "push_subscriptions", op: "update", values: { device: "iPhone" }, filters: [{ col: "endpoint", op: "eq", val: "https://e/1" }, { col: "device", op: "is", val: null }], columns: "id" });
  ok("is(null) で絞れる", isNull.data?.length === 1);

  // --- 家族の変更の番号
  const rev0 = (await req(U.A.cookie, "/api/rev")).data[ha];
  const w = await ins("A2", "items", { household_id: ha, name: "卵", qty: 6 });
  const rev1 = (await req(U.A.cookie, "/api/rev")).data[ha];
  ok("家族が書くと番号が進む(アプリが読み直す)", rev1 === rev0 + 1, [rev0, rev1, w.error]);
  ok("他人の家庭の番号は見えない", (await req(U.X.cookie, "/api/rev")).data[ha] === undefined);

  // --- 招待制の辞書
  const sa = (await rpc("A", "dict_status")).data;
  ok("最初の家庭の作成者が管理者", sa.role === "admin", sa);
  const st = (await rpc("A", "admin_stats")).data;
  ok("管理者はまとめを見られる", st && st.households >= 1 && typeof st.items_food === "number", st);
  ok("買い物リストを使った家庭が数えられる", (st.features30?.shopping ?? 0) >= 1, st.features30);
  ok("まとめに家庭の名前・食品名は入らない", !JSON.stringify(st).includes("わが家") && !JSON.stringify(st).includes("醤油"));
  await fail("管理者以外はまとめを見られない", rpc("X", "admin_stats"));
  ok("家族(A2)は協力者ではない", (await rpc("A2", "dict_status")).data.role === "none");
  await rpc("B", "dict_join", { p_code: sa.code });
  const sb = (await rpc("B", "dict_status")).data;
  ok("招待で協力者になる", sb.role === "contributor", sb);
  await rpc("C", "dict_join", { p_code: sb.code.toLowerCase() });
  ok("協力者の招待で参加", (await rpc("C", "dict_status")).data.role === "contributor");
  await fail("間違った招待コード", rpc("X", "dict_join", { p_code: "AAAAAAAAAA" }));
  const look = async (u: Who, c: string) => ((await rpc(u, "barcode_lookup", { p_code: c })).data?.[0]?.name ?? null) as string | null;
  ok("家庭のアプリの登録は1家庭だけなら辞書に出ない", (await look("X", "4901234567894")) === null);
  await ins("X", "barcodes", { household_id: hx, code: "4901234567894", name: "森永 焼プリン", cat: "snack" });
  ok("招待されていない家庭の票は数えない", (await look("C", "4901234567894")) === null);
  await ins("B", "dict_entries", { household_id: hb, code: "4901234567894", name: "森永 焼ﾌﾟﾘﾝ", cat: "snack" });
  ok("協力者の辞書づくり(表記ゆれ)で出る", (await look("X", "4901234567894")) === "森永 焼プリン");
  ok("辞書づくりの登録は家庭のbarcodesに入らない", (await sel("B", "barcodes")).length === 0);
  await ins("A2", "dict_entries", { household_id: ha, code: "4900000000002", name: "カルビー ポテトチップス", cat: "snack" });
  await ins("A", "barcodes", { household_id: ha, code: "4900000000002", name: "カルビー ポテトチップス", cat: "snack" });
  ok("協力者が辞書づくりで登録した物は1人でもすぐ出る", (await look("C", "4900000000002")) === "カルビー ポテトチップス");
  await q("A2", { table: "dict_entries", op: "delete", filters: [{ col: "household_id", op: "eq", val: ha }] });
  ok("辞書づくりで消しても本体の記憶は残る", (await sel("A", "barcodes", [{ col: "code", op: "eq", val: "4900000000002" }])).length === 1);
  await ins("A", "barcodes", { household_id: ha, code: "4987000000001", name: "母の薬", cat: "d_med" });
  await ins("B", "dict_entries", { household_id: hb, code: "4987000000001", name: "母の薬", kind: "daily", cat: "d_med" });
  ok("薬は辞書に出ない", (await look("C", "4987000000001")) === null);
  ok("ログインなしは辞書を引けない", (await rpc(null, "barcode_lookup", { p_code: "4901234567894" })).status === 401);
  // 名前を直すと票も直る(前のトリガーと同じ)
  await q("X", { table: "barcodes", op: "update", values: { name: "X家のプリン" }, filters: [{ col: "household_id", op: "eq", val: hx }, { col: "code", op: "eq", val: "4901234567894" }] });
  ok("名前を直すと自分の辞書も直る", (await look("X", "4901234567894")) === "X家のプリン");
  await q("X", { table: "barcodes", op: "update", values: { name: "森永 焼プリン" }, filters: [{ col: "household_id", op: "eq", val: hx }, { col: "code", op: "eq", val: "4901234567894" }] });

  // --- 2段階認証
  const en = await req(U.A.cookie, "/api/auth/mfa/enroll", { factorType: "totp", friendlyName: "テスト" });
  ok("認証アプリの登録を始められる(QRコード付き)", en.data?.totp?.qr_code?.includes("<svg") && en.data?.totp?.secret, en.error);
  const step = Math.floor(Date.now() / 30000);
  ok("違うコードは断る", (await req(U.A.cookie, "/api/auth/mfa/verify", { factorId: en.data.id, code: "000000" === (await totpAt(en.data.totp.secret, step)) ? "111111" : "000000" })).error);
  const v = await req(U.A.cookie, "/api/auth/mfa/verify", { factorId: en.data.id, code: await totpAt(en.data.totp.secret, step) });
  ok("正しいコードで登録が終わる", !v.error, v.error);
  ok("このログインは aal2 になる", (await req(U.A.cookie, "/api/auth/mfa/aal")).data?.currentLevel === "aal2");
  ok("同じコードは2回使えない", (await req(U.A.cookie, "/api/auth/mfa/verify", { factorId: en.data.id, code: await totpAt(en.data.totp.secret, step) })).error);
  const A1 = (await req(null, "/api/auth/login", { email: "a@example.com", password: "password-かず" })).cookie!;
  const aalA1 = (await req(A1, "/api/auth/mfa/aal")).data;
  ok("パスワードだけのログインは aal1(コード待ち)", aalA1.currentLevel === "aal1" && aalA1.nextLevel === "aal2", aalA1);
  ok("aal1 では認証アプリを外せない", (await req(A1, "/api/auth/mfa/unenroll", { factorId: en.data.id })).error?.message.includes("AAL2"));
  raw.prepare("update sessions set created_at = ? where aal = 'aal1' and user_id = ?").run(new Date(Date.now() - 16 * 60000).toISOString(), U.A.id);
  ok("登録した人は15分以内にコードを入れないとログアウト", (await req(A1, "/api/auth/session")).data.session === null);

  // --- 管理者用ページで辞書を直す(持ち主だけ・直すのは2段階認証のときだけ)
  const A1b = (await req(null, "/api/auth/login", { email: "a@example.com", password: "password-かず" })).cookie!;
  const asA1 = (name: string, args: Record<string, unknown> = {}) => req(A1b, "/api/rpc/" + name, args);
  ok("持ち主は辞書の一覧を見られる", (await asA1("admin_dict_list", { p_q: "" })).data?.some((r: { code: string }) => r.code === "4901234567894"));
  ok("持ち主かどうか:持ち主はtrue", (await rpc("A", "am_i_app_owner")).data === true);
  ok("持ち主かどうか:ほかの人はfalse", (await rpc("B", "am_i_app_owner")).data === false);
  await fail("持ち主以外は辞書の一覧を見られない", rpc("B", "admin_dict_list", { p_q: "" }));
  await ins("A", "barcodes", { household_id: ha, code: "4901111111113", name: "うちだけの品", cat: "snack" });
  ok("家庭のアプリだけの登録は一覧に出ない", !(await rpc("A", "admin_dict_list", { p_q: "" })).data.some((r: { code: string }) => r.code === "4901111111113"));
  ok("一覧を番号で探せる", (await rpc("A", "admin_dict_list", { p_q: "490123" })).data.some((r: { code: string }) => r.code === "4901234567894"));
  ok("一覧を名前で探せる", (await rpc("A", "admin_dict_list", { p_q: "焼プリン" })).data.some((r: { code: string }) => r.code === "4901234567894"));
  const setArgs = { p_code: "4901234567894", p_name: "森永 焼プリン 3個パック", p_kind: "food", p_cat: "snack", p_store: "fridge", p_unit: "個" };
  const noMfa = await asA1("admin_dict_set", setArgs);
  ok("2段階認証なしでは直せない", noMfa.error?.message === "mfa required" && noMfa.error?.code === "42501", noMfa);
  await fail("2段階認証なしでは隠せない", asA1("admin_dict_hide", { p_code: "4901234567894", p_hidden: true }));
  await fail("協力者は直せない", rpc("B", "admin_dict_set", { ...setArgs, p_name: "いたずら" }));
  await fail("おかしな置き場所は直せない", rpc("A", "admin_dict_set", { ...setArgs, p_store: "moon" }));
  await rpc("A", "admin_dict_set", setArgs);
  ok("直した名前が辞書に出る", (await look("C", "4901234567894")) === "森永 焼プリン 3個パック");
  ok("自分の家庭の登録は、直しても自分には自分の名前", (await look("X", "4901234567894")) === "森永 焼プリン");
  ok("一覧では「直した」になる", (await rpc("A", "admin_dict_list", { p_q: "4901234567894" })).data[0]?.reason === "edited");
  await rpc("A", "admin_dict_hide", { p_code: "4901234567894", p_hidden: true });
  ok("隠すと辞書に出ない", (await look("C", "4901234567894")) === null);
  ok("隠した物も一覧には出る", (await rpc("A", "admin_dict_list", { p_q: "4901234567894" })).data[0]?.reason === "hidden");
  const dlistBefore = (await rpc("A", "dict_status")).data.listed;
  const dlog = (await rpc("A", "admin_dict_log", { p_limit: 10 })).data;
  ok("履歴が残る(新しい順)", dlog.length === 2 && dlog[0].action === "hide" && dlog[1].action === "edit" && dlog[0].after.hidden === true, dlog);
  await rpc("A", "admin_dict_undo", { p_id: dlog[0].id });
  ok("1つ前に戻すと、直した名前で出る", (await look("C", "4901234567894")) === "森永 焼プリン 3個パック");
  ok("隠すと載った件数が減る", (await rpc("A", "dict_status")).data.listed === dlistBefore + 1);
  await rpc("A", "admin_dict_clear", { p_code: "4901234567894" });
  ok("直した内容を消すと協力者の登録に戻る", (await look("C", "4901234567894")) === "森永 焼プリン");
  ok("戻した操作も履歴に残る", (await rpc("A", "admin_dict_log", { p_limit: 10 })).data.map((x: { action: string }) => x.action).join(",") === "clear,undo,hide,edit");
  await rpc("A", "admin_dict_hide", { p_code: "4901234567894", p_hidden: true });
  await rpc("A", "admin_dict_hide", { p_code: "4901234567894", p_hidden: false });
  ok("隠しただけなら、やめると元どおり", (await look("C", "4901234567894")) === "森永 焼プリン" && (raw.prepare("select count(*) n from dict_overrides").get() as { n: number }).n === 0);
  const ctb = (await rpc("A", "admin_contributors")).data;
  ok("協力者の一覧を見られる", ctb.length === 3 && ctb.some((x: { user_id: string; dict_count: number }) => x.user_id === U.B.id && x.dict_count >= 1), ctb);
  await fail("持ち主以外は協力者の一覧を見られない", rpc("B", "admin_contributors"));
  await rpc("A", "admin_contributor_set", { p_user: U.B.id, p_active: false });
  ok("協力者を止めると、その人の辞書づくり登録は外れる", (await look("C", "4901234567894")) === null);
  await rpc("A", "admin_contributor_set", { p_user: U.B.id, p_active: true });
  ok("再開すると戻る", (await look("C", "4901234567894")) === "森永 焼プリン");

  // --- 辞書の名前は最初に登録した協力者のもの・「直してほしい」の知らせ
  await ins("B", "dict_entries", { household_id: hb, code: "4902222222226", name: "ビーの名前", cat: "snack" });
  raw.prepare("update barcode_votes set created_at = ? where code = '4902222222226'").run(new Date(Date.now() - 3600000).toISOString());
  await ins("C", "dict_entries", { household_id: hc, code: "4902222222226", name: "シーの名前", cat: "snack" });
  ok("あとから別の協力者が登録しても、辞書の名前は最初の人のまま", (await look("X", "4902222222226")) === "ビーの名前");
  ok("あとから登録した人の家庭には自分の名前", (await look("C", "4902222222226")) === "シーの名前");
  const le = (await rpc("C", "dict_listed_entry", { p_code: "4902222222226" })).data[0];
  ok("辞書づくり用:辞書に載っている中身を返す", le?.name === "ビーの名前" && le?.reason === "dict", le);
  ok("辞書づくり用:載っていない番号は空", (await rpc("C", "dict_listed_entry", { p_code: "4909999999990" })).data.length === 0);
  await rpc("C", "dict_report", { p_code: "4902222222226", p_suggest: "ビー 正しい名前 100g", p_note: "パッケージの表記と違う" });
  await rpc("C", "dict_report", { p_code: "4902222222226", p_suggest: "ビー 正しい名前 120g", p_note: null });
  await fail("協力者でない人は知らせを送れない", rpc("X", "dict_report", { p_code: "4902222222226", p_suggest: "いたずら" }));
  await fail("辞書に載っていない物は知らせられない", rpc("C", "dict_report", { p_code: "4909999999990", p_suggest: "なにか" }));
  await fail("名前が空の知らせは送れない", rpc("C", "dict_report", { p_code: "4902222222226", p_suggest: "  " }));
  const rps = (await rpc("A", "admin_reports", { p_status: "open" })).data;
  ok("管理者は知らせを見られる(同じ人の送り直しは1件)", rps.length === 1 && rps[0].suggest === "ビー 正しい名前 120g" && rps[0].shown_name === "ビーの名前" && rps[0].reporter_name !== "", rps);
  await fail("管理者以外は知らせを見られない", rpc("B", "admin_reports", { p_status: "open" }));
  ok("管理者のまとめに未対応の件数", (await rpc("A", "admin_stats")).data.reports_open === 1);
  await fail("2段階認証なしでは知らせから直せない", asA1("admin_report_resolve", { p_id: rps[0].id, p_apply: true }));
  await rpc("A", "admin_report_resolve", { p_id: rps[0].id, p_apply: true, p_name: null });
  ok("知らせから直すと辞書の名前が変わる", (await look("X", "4902222222226")) === "ビー 正しい名前 120g");
  ok("直した知らせは対応済みになる", (await rpc("A", "admin_reports", { p_status: null, p_id: rps[0].id })).data[0].status === "done" && (await rpc("A", "admin_stats")).data.reports_open === 0);
  await fail("対応済みの知らせはもう一度は直せない", rpc("A", "admin_report_resolve", { p_id: rps[0].id, p_apply: true }));
  await rpc("C", "dict_report", { p_code: "4902222222226", p_suggest: "もっと別の名前" });
  const r2 = (await rpc("A", "admin_reports", { p_status: "open" })).data[0];
  await rpc("A", "admin_report_resolve", { p_id: r2.id, p_apply: false });
  ok("「このままにする」は名前を変えない", (await look("X", "4902222222226")) === "ビー 正しい名前 120g" && (await rpc("A", "admin_reports", { p_status: null, p_id: r2.id })).data[0].status === "dismissed");
  await rpc("A", "admin_dict_clear", { p_code: "4902222222226" });
  await q("B", { table: "dict_entries", op: "delete", filters: [{ col: "code", op: "eq", val: "4902222222226" }] });
  await q("C", { table: "dict_entries", op: "delete", filters: [{ col: "code", op: "eq", val: "4902222222226" }] });

  await fail("協力者は管理できない", rpc("B", "dict_set_active", { p_user: U.C.id, p_active: false }));
  ok("協力者は一覧を見られない", (await rpc("B", "dict_contributors")).data.length === 0);
  ok("管理者は一覧を見られる", (await rpc("A", "dict_contributors")).data.length === 3);
  const listed = (await rpc("A", "dict_status")).data.listed;
  ok("載った件数", listed === 1, String(listed));
  await rpc("A", "dict_set_active", { p_user: U.B.id, p_active: false, p_with_invited: true });
  ok("止めると招待した人も止まる", (await rpc("C", "dict_status")).data.role === "stopped");
  ok("止めた人の票は消える", (await look("C", "4901234567894")) === null);
  ok("自分の家庭の登録は自分にはすぐ出る(協力者でなくても)", (await look("X", "4901234567894")) === "森永 焼プリン");
  await rpc("A", "dict_set_active", { p_user: U.B.id, p_active: true });
  ok("戻せる", (await look("X", "4901234567894")) === "森永 焼プリン");

  // --- カテゴリ・箱買い
  const cats = (await sel("A", "households"))[0].categories.map((c: { id: string }) => c.id);
  ok("新しい家庭に飲み物カテゴリ", cats.includes("drink") && cats.includes("snack"));
  await ins("A2", "items", { household_id: ha, name: "カイロ", cat: "d_other", qty: 60, unit: "個", pack_size: 30, pack_unit: "箱", low_qty: 5, kind: "daily", type: "none" });
  const kairo = (await sel("A2", "items", [{ col: "name", op: "eq", val: "カイロ" }]))[0];
  ok("入数を保存できる", kairo?.pack_size === 30 && kairo.pack_unit === "箱" && kairo.low_qty === 5, kairo);
  await fail("入数は2以上", ins("A2", "items", { household_id: ha, name: "x", pack_size: 1 }));
  ok("日用品を使った家庭が数えられる", (await rpc("A", "admin_stats")).data.features30?.daily === 1);

  // --- 商品情報(キーがないときは問い合わせない)
  ok("ログインなしは商品情報を使えない", (await req(null, "/api/fn/jan", { code: "4901085141434" })).status === 401);
  ok("キーがないときは no_key", (await req(U.A.cookie, "/api/fn/jan", { code: "4901085141434" })).data?.reason === "no_key");
  ok("辞書にあれば辞書から返す", (await req(U.X.cookie, "/api/fn/jan", { code: "4901234567894", dict: true })).data?.source === "dict");
  ok("お知らせの鍵はログインなしで取れる", typeof (await req(null, "/api/fn/notify", { action: "pubkey" })).data?.publicKey === "string");

  // --- 家庭を消すと全部消える
  raw.prepare("delete from households where id = ?").run(hb);
  ok("家庭削除で辞書づくりの登録と票も消える", (raw.prepare("select count(*) n from barcode_votes where household_id = ?").get(hb) as { n: number }).n === 0);

  // --- アカウント削除
  const beforeItems = (await sel("A2", "items")).length;
  const delA = await rpc("A", "delete_my_account");
  ok("アカウントを消すとこのスマホのログインも消える", delA.cookie?.endsWith("=") && !delA.error, delA);
  ok("Aのログイン情報が消える", (raw.prepare("select count(*) n from users where id = ?").get(U.A.id) as { n: number }).n === 0);
  ok("Aのログインは使えなくなる", (await req(U.A.cookie, "/api/db", { table: "items", op: "select" })).status === 401);
  ok("家族の家庭と在庫は残る", (await sel("A2", "items")).length === beforeItems && beforeItems > 0);
  ok("家族が作成者を引き継ぐ", (await sel("A2", "household_members", [{ col: "user_id", op: "eq", val: U.A2.id }]))[0].role === "owner");
  ok("Aの通知登録が消える", (raw.prepare("select count(*) n from push_subscriptions where user_id = ?").get(U.A.id) as { n: number }).n === 0);
  ok("在庫の作成者は空になるだけ", (raw.prepare("select count(*) n from items where created_by is null").get() as { n: number }).n >= 1);
  await ins("C", "dict_entries", { household_id: hc, code: "4900000000077", name: "テスト", cat: "snack" });
  await rpc("C", "delete_my_account");
  ok("1人の家庭は家庭ごと消える", (raw.prepare("select count(*) n from households where id = ?").get(hc) as { n: number }).n === 0);
  ok("その家庭の辞書の票も消える", (raw.prepare("select count(*) n from barcode_votes where household_id = ?").get(hc) as { n: number }).n === 0);
  ok("協力者の情報も消える", (raw.prepare("select count(*) n from dict_contributors where user_id = ?").get(U.C.id) as { n: number }).n === 0);
  ok("他人(X)は影響なし", (await sel("X", "households")).length === 1);
  ok("ログインなしでは削除できない", (await rpc(null, "delete_my_account")).status === 401);

  console.log(`サーバー: 合格 ${pass} / ${pass + fails.length}`);
  assert.deepEqual(fails, []);
});
