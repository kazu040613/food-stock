// 商品情報APIの中継のテスト(ネットにはつながない部分)
import { test } from "node:test";
import assert from "node:assert/strict";
import { fromApi, fromApiError, isInstore, validJan } from "../supabase/functions/jan/core";

test("JANのチェックデジット", () => {
  assert.equal(validJan("4901085141434"), true);   // ドキュメントの例
  assert.equal(validJan("2000000000008"), true);
  assert.equal(validJan("2000000000009"), false);  // チェックデジット違い
  assert.equal(validJan("4901234567894"), true);
  assert.equal(validJan("49012345"), false);
  assert.equal(validJan("abc"), false);
});

test("お店独自のコードは問い合わせない(テスト用コードは例外)", () => {
  assert.equal(isInstore("2012345678903"), false); // テスト用コード
  assert.equal(isInstore("2112345678900"), true);
  assert.equal(isInstore("0212345678901"), true);
  assert.equal(isInstore("4901085141434"), false);
  assert.equal(isInstore("20123454"), true);
});

test("応答の変換", () => {
  assert.deepEqual(fromApi({ jan: "4901085141434", displayName: "カルビー ポテトチップス うすしお", name: "ポテトチップス うすしお", maker: "カルビー", genre: "菓子", updatedAt: null }),
    { found: true, name: "カルビー ポテトチップス うすしお", maker: "カルビー", genre: "菓子" });
  assert.equal((fromApi({ jan: "2000000000022", displayName: "", name: "テスト旧データ", maker: "", genre: "テスト", updatedAt: null }) as { name: string }).name, "テスト旧データ");
  assert.deepEqual(fromApiError(404, "product_not_found"), { found: false, reason: "not_found" });
  assert.deepEqual(fromApiError(400, "instore_code"), { found: false, reason: "instore" });
  assert.deepEqual(fromApiError(429, "rate_limited"), { found: false, reason: "rate_limited" });
  assert.deepEqual(fromApiError(401, "unauthorized"), { found: false, reason: "error" });
});

test("商品データベースの結果から分類を決める", async () => {
  const { apiHitFrom } = await import("../lib/dict");
  const a = apiHitFrom("カルビー ポテトチップス うすしお", "菓子");
  assert.equal(a.kind, "food"); assert.equal(a.cat, "snack"); assert.equal(a.source, "api");
  const b = apiHitFrom("サントリー 天然水 550ml", "飲料");
  assert.equal(b.cat, "drink"); assert.equal(b.unit, "本");
  const c = apiHitFrom("花王 アタック 詰め替え 1.6kg", "洗剤");
  assert.equal(c.kind, "daily"); assert.equal(c.cat, "d_clean");
  const d = apiHitFrom("キッコーマン 特選丸大豆しょうゆ 1L", "");
  assert.equal(d.kind, "food"); assert.equal(d.cat, "season");
});
