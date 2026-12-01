// 名前からの分類・数量表示などのテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { fmtQty, guessFoodCat, hasSpareStyle, sameThing, shopCat } from "../lib/logic";
import { guessDailyCat } from "../lib/daily";

test("食品名からカテゴリを推測する", () => {
  const cases: [string, string | null][] = [
    ["サントリー 天然水 550ml", "drink"], ["伊藤園 お〜いお茶 2L", "drink"], ["午後の紅茶 ミルクティー", "drink"], ["お茶漬けの素", "processed"],
    ["森永 焼プリン 3個パック", "snack"], ["紅茶クッキー", "snack"], ["キッコーマン 特選丸大豆しょうゆ 1L", "season"], ["明治おいしい牛乳 1000ml", "dairy"],
    ["マルハ サバ缶 水煮", "processed"], ["日清 カップヌードル", "staple"], ["ハーゲンダッツ バニラ", "frozen"], ["冷凍うどん", "frozen"],
    ["コカ・コーラ 500ml", "drink"], ["鶏もも肉", "meat"], ["チーズ", "dairy"], ["カフェラテ 240ml", "drink"], ["ヨーグルト", "dairy"],
    ["食パン", "staple"], ["ツナ缶", "processed"], ["ツナの水煮", "processed"], ["サワークリーム", "dairy"], ["キッコーマン 豆乳 1000ml", "drink"],
    ["コーヒーゼリー", "snack"], ["サラダ油", "season"], ["油揚げ", "processed"], ["塩鮭", "meat"], ["キリン 一番搾り 350ml", "drink"],
  ];
  const wrong = cases.filter(([n, e]) => guessFoodCat(n) !== e).map(([n, e]) => `${n} → ${guessFoodCat(n)}(期待 ${e})`);
  assert.deepEqual(wrong, []);
  assert.equal(guessFoodCat("なにか謎の商品"), null);
  assert.equal(guessFoodCat(""), null);
});

test("日用品のカテゴリ", () => {
  assert.equal(guessDailyCat("トイレットペーパー"), "d_paper");
  assert.equal(guessDailyCat("食器用洗剤"), "d_clean");
});

test("予備の表示は調味料だけ", () => {
  assert.equal(hasSpareStyle({ cat: "season", unit: "本", kind: "food" }), true);
  assert.equal(hasSpareStyle({ cat: "snack", unit: "個", kind: "food" }), false);   // プリンは「2個」
  assert.equal(hasSpareStyle({ cat: "d_paper", unit: "箱", kind: "daily" }), false); // ティッシュは「9箱」
});

test("数量の表示", () => {
  assert.equal(fmtQty(2), "2");
  assert.equal(fmtQty(0.5), "½");
});

test("買い物リスト", () => {
  assert.equal(sameThing("牛乳", "牛乳"), true);
  assert.equal(shopCat("トイレットペーパー"), "d_paper");
});
