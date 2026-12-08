// 商品名から箱・パックの入数を読み取るテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { oftenSmallPacks, parsePack } from "../lib/packParse";

const pick = (name: string) => {
  const g = parsePack(name);
  return g ? `${g.size}${g.unit}${g.sure ? "" : "?"}` : null;
};

test("入数を自動で読み取る", () => {
  const cases: [string, string | null][] = [
    ["カルビー ポテトチップス 120g(20g×6個入)", "6個"],
    ["カルビー ポテトチップス 120g（20g×6袋）", "6袋"],
    ["森永 ヨーグルト 70g×3", "3個"],
    ["サントリー 天然水 500ml×24本", "24本"],
    ["森永 焼プリン 6個入", "6個"],
    ["森永 焼プリン 3個パック", "3個"],
    ["明治 ブルガリアヨーグルト 4連", "4個"],
    ["雪印 6Pチーズ 6P", "6個"],
    ["日清 チキンラーメン 5食入り", "5食"],
    ["丸美屋 麻婆豆腐の素 3人前×2袋", "2袋"],
    ["カロリーメイト 4本入", "4本"],
    ["グリコ ポッキー 2袋入 × 2", "2袋"],
  ];
  for (const [name, want] of cases) assert.equal(pick(name), want, name);
});

test("入数ではないものは読まない", () => {
  const cases = [
    "明治 おいしい牛乳 1000ml", "丸美屋食品 麻婆豆腐の素 ひき肉入り 中辛 162g", "超熟 6枚切", "アルミホイル 25cm×15m",
    "お米 2.5kg", "ラップ 30cm×50m", "コカ・コーラ アクエリアス SUPERIOR HYDRATION 500ml", "BOX 3", "麻婆豆腐の素 2回分",
  ];
  for (const name of cases) assert.equal(pick(name), null, name);
});

test("迷うときは聞く", () => {
  assert.equal(pick("ネピア トイレットペーパー 12ロール"), "12ロール?");
  assert.equal(pick("森永 プリン 2個×3パック"), "2個?");
  assert.equal(pick("パナソニック 単3電池 4本"), "4本?");
});

test("小分けが多い商品", () => {
  assert.ok(oftenSmallPacks("丸美屋食品 麻婆豆腐の素 ひき肉入り 中辛 162g"));
  assert.ok(oftenSmallPacks("ハウス バーモントカレー 中辛"));
  assert.ok(!oftenSmallPacks("明治 おいしい牛乳 1000ml"));
});
