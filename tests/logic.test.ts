// 名前からの分類・数量表示などのテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { sameItem, leaveRoom, fmtQty, guessFoodCat, hasSpareStyle, qtyText, sameThing, shopCat } from "../lib/logic";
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

test("箱・パック買いの表示", () => {
  const base = { id: "x", household_id: "h", name: "カイロ", cat: "d_other", store: "room", type: "none", date: "2026-12-02", est: null,
    unit: "個", memo: "", opened: false, opened_at: null, code: null, frozen_at: null, frozen_days: null, thawed_at: null, kind: "daily",
    pack_size: 30, pack_unit: "箱", created_at: "" } as const;
  assert.equal(qtyText({ ...base, qty: 60 }), "60個(30個入り×2箱)");
  assert.equal(qtyText({ ...base, qty: 30 }), "30個(30個入り×1箱)");
  assert.equal(qtyText({ ...base, qty: 48 }), "48個");
  assert.equal(qtyText({ ...base, qty: 9, pack_size: null }), "9個");
});

import { splitName, joinName } from "../components/NameParts";
test("辞書の名前を3つに分ける", () => {
  assert.deepEqual(splitName("明治 おいしい牛乳 1000ml"), { maker: "明治", product: "おいしい牛乳", size: "1000ml" });
  assert.deepEqual(splitName("カルビー ポテトチップス うすしお味 60g"), { maker: "カルビー", product: "ポテトチップス うすしお味", size: "60g" });
  assert.deepEqual(splitName("森永 焼プリン 3個パック"), { maker: "森永", product: "焼プリン", size: "3個パック" });
  assert.deepEqual(splitName("キャベツ"), { maker: "", product: "キャベツ", size: "" });
  assert.deepEqual(splitName("天然水 2L"), { maker: "", product: "天然水", size: "2L" });
  assert.equal(joinName({ maker: " 花王", product: "アタック  詰め替え", size: "1.6kg" }), "花王 アタック 詰め替え 1.6kg");
  assert.equal(joinName({ maker: "", product: "もやし", size: "" }), "もやし");
});

import { foodOf, canFreeze, qtyOf } from "../lib/logic";
test("加工品は名前の素材として扱わない・½を保存できる", () => {
  assert.equal(foodOf("ハウス 完熟トマトのハヤシライスソース", "season"), null);
  assert.ok(foodOf("トマト", "veg"));
  assert.ok(foodOf("牛乳", "drink")); // 飲み物カテゴリに入れた牛乳は牛乳のまま
  assert.equal(canFreeze({ name: "完熟トマトのハヤシライスソース", store: "room", frozen_at: null, cat: "season" }), false);
  assert.equal(qtyOf(0.5), 0.5); assert.equal(qtyOf("1.5"), 1.5); assert.equal(qtyOf(0), 1); assert.equal(qtyOf(""), 1);
});

test("ルー・〇〇の素は調味料、レトルトは加工品", () => {
  for (const n of ["カレールー", "ハウス バーモントカレー 中辛", "シチューの素", "ハヤシライスの素", "ハウス 完熟トマトのハヤシライスソース", "麻婆豆腐の素", "ウスターソース"])
    assert.equal(guessFoodCat(n), "season", n);
  for (const n of ["レトルトカレー", "ボンカレーゴールド 中辛", "トマト缶"]) assert.equal(guessFoodCat(n), "processed", n);
  assert.notEqual(guessFoodCat("ブルーベリー"), "season");
  assert.notEqual(guessFoodCat("グレープフルーツ"), "season");
});

import { lookupFood, CAT_TIP } from "../lib/logic";
test("お菓子の味(チーズ・塩)を素材と取り違えない", () => {
  for (const n of ["じゃがりこ チーズ", "じゃがりこチーズ", "せんべい 塩味", "明治 カール チーズあじ", "ハッピーターン", "とんがりコーン"]) {
    assert.equal(guessFoodCat(n), "snack", n);
    assert.equal(lookupFood(n), null, n);
  }
  assert.equal(lookupFood("雪印 6Pチーズ")?.cat, "dairy");
  assert.equal(lookupFood("トマト")?.cat, "veg");
  assert.equal(lookupFood("合わせ味噌")?.cat, "season");
  assert.ok(CAT_TIP.snack.includes("湿気"));
});

test("定番の商品名(ブランド)でカテゴリを当てる", () => {
  const want: [string, string][] = [
    ["きのこの山", "snack"], ["カントリーマアム", "snack"], ["ハイチュウ グレープ", "snack"], ["チーズ鱈", "snack"],
    ["ガリガリ君 ソーダ", "frozen"], ["爽 バニラ", "frozen"], ["スーパーカップ バニラ", "frozen"], ["アイスクリーム", "frozen"],
    ["爽健美茶", "drink"], ["綾鷹", "drink"], ["午後の紅茶 ミルクティー", "drink"], ["アイスコーヒー", "drink"], ["アサヒスーパードライ", "drink"],
    ["日清 スーパーカップ1.5倍 豚骨", "staple"], ["カップヌードル シーフード", "staple"], ["サトウのごはん", "staple"], ["超熟 6枚切", "staple"],
    ["シーチキン", "processed"], ["クノール コーンスープ", "processed"], ["味の素", "season"], ["焼そばソース", "season"],
    ["R-1", "dairy"], ["6Pチーズ", "dairy"], ["いちご", "veg"], ["トマト", "veg"], ["鶏もも", "meat"],
  ];
  for (const [n, c] of want) assert.equal(guessFoodCat(n), c, n);
});

import { addDays, badge, longLabel, status, isIce } from "../lib/logic";
test("期限なし(アイスなど)は期限切れ扱いにしない", () => {
  const it = { id: "x", name: "ガリガリ君", cat: "frozen", store: "freezer", type: "none", date: "2020-01-01", qty: 1, unit: "本" } as never;
  assert.equal(status(it), "ok");
  assert.equal(longLabel(it), "期限なし");
  assert.deepEqual(badge(it), ["期限なし", ""]);
  assert.ok(isIce("ガリガリ君 ソーダ")); assert.ok(isIce("アイスクリーム")); assert.ok(isIce("爽 バニラ"));
  assert.ok(!isIce("冷凍うどん")); assert.ok(!isIce("アイスコーヒー"));
});

test("一覧の期限の表示は、そのまま読める言葉", () => {
  const base = { id: "x", name: "牛乳", cat: "dairy", store: "fridge", qty: 1, unit: "本" };
  const day = (n: number) => addDays(n); // アプリと同じ「その土地の日付」で作る(UTCだと日本の深夜にずれる)
  assert.deepEqual(badge({ ...base, type: "shohi", date: day(1) } as never), ["明日まで", "消費期限"]);
  assert.deepEqual(badge({ ...base, type: "shomi", date: day(9) } as never), ["あと9日", "賞味期限"]);
  assert.deepEqual(badge({ ...base, type: "shomi", date: day(-3) } as never), ["3日すぎ", "賞味期限"]);
});

import { DAILY_CATS } from "../lib/daily";
test("日用品:キッチン用品と電池・日用雑貨を分ける", () => {
  for (const n of ["サランラップ", "アルミホイル", "ゴミ袋 45L", "ジップロック", "割り箸", "紙コップ", "クッキングシート", "コーヒーフィルター"]) assert.equal(guessDailyCat(n), "d_kitchen", n);
  for (const n of ["乾電池 単3", "LED電球", "カイロ", "保冷剤", "ムシューダ"]) assert.equal(guessDailyCat(n), "d_supply", n);
  assert.equal(guessDailyCat("キッチンペーパー"), "d_paper");
  assert.equal(guessDailyCat("リップクリーム"), "d_bath");
  assert.equal(guessDailyCat("袋止めクリップ"), null); // 「リップ」で洗面にしない
  assert.ok(DAILY_CATS.some((c) => c.id === "d_kitchen"));
});

test("名前の分け方:寸法を内容量に、知らない語をメーカーにしない", () => {
  assert.deepEqual(splitName("アルミホイル 25cm×15m"), { maker: "", product: "アルミホイル", size: "25cm×15m" });
  assert.deepEqual(splitName("東洋アルミ アルミホイル 25cm×15m"), { maker: "東洋アルミ", product: "アルミホイル", size: "25cm×15m" });
  assert.deepEqual(splitName("ゴミ袋 45L 30枚入"), { maker: "", product: "ゴミ袋", size: "45L 30枚入" });
  assert.deepEqual(splitName("ポテトチップス うすしお味"), { maker: "", product: "ポテトチップス うすしお味", size: "" });
});

import { validCode, normCode } from "../lib/dict";
test("バーコードの番号の検算(8・12・13桁)", () => {
  assert.ok(validCode("4901234567894"));
  assert.ok(!validCode("4901234567895"));     // 最後の1桁が違う
  assert.ok(validCode("2000000000008"));
  assert.ok(validCode("49123456"));           // 8桁
  assert.equal(normCode("012345678905"), "0012345678905");
  assert.ok(validCode("012345678905"));       // 12桁(UPC)
  assert.ok(!validCode("49012345"));
  assert.ok(!validCode("12345"));
});

import { learnMaker } from "../components/NameParts";
import { apiHitFrom } from "../lib/dict";
test("商品データベースのメーカー名で名前を分ける", () => {
  assert.equal(splitName("アサヒ飲料 特濃グレープスカッシュ 500ml").maker, "");
  const h = apiHitFrom("アサヒ飲料 特濃グレープスカッシュ 500ml", "", "アサヒ飲料");
  assert.equal(h.cat, "drink");
  assert.equal(h.maker, "アサヒ飲料");
  assert.deepEqual(splitName("アサヒ飲料 特濃グレープスカッシュ 500ml"), { maker: "アサヒ飲料", product: "特濃グレープスカッシュ", size: "500ml" });
  learnMaker("A B"); // 空白を含むものは覚えない
  assert.equal(splitName("A B 商品").maker, "A"); // 3語なので先頭がメーカー(従来どおり)
});

test("常温から移すと、常温の置き場所を消す", () => {
  const food = { kind: "food", place: "パントリー" };
  assert.equal(leaveRoom(food, { store: "freezer" as const, place: undefined as string | null | undefined }).place, null);
  assert.equal(leaveRoom(food, { store: "fridge" as const, place: undefined as string | null | undefined }).place, null);
  assert.equal("place" in leaveRoom(food, { store: "room" as const }), false);
  assert.equal("place" in leaveRoom(food, { qty: 1 } as { qty: number; store?: undefined }), false);
  assert.equal("place" in leaveRoom({ kind: "daily", place: "洗面所" }, { store: "fridge" as const }), false);
});

test("同じ物か:ひとまとめの食品データ(お菓子など)でも、別の商品は同じにしない", () => {
  assert.equal(sameItem("湖池屋 ポテトチップス のり塩 119g", "シャトレーゼ チョコバッキー"), false);
  assert.equal(sameItem("しめじ", "えのき"), false);
  assert.equal(sameItem("うどん", "ラーメン"), false);
  assert.equal(sameItem("ポテトチップス", "湖池屋 ポテトチップス のり塩 119g"), true);
  assert.equal(sameItem("冷凍餃子", "餃子"), true);
  assert.equal(sameItem("玉ねぎ", "たまねぎ"), true);
  assert.equal(sameItem("牛乳", "明治 おいしい牛乳"), true);
  assert.equal(sameThing("湖池屋 ポテトチップス", "シャトレーゼ チョコバッキー"), false);
});

test("同じ物か:メーカー名の付いた商品どうしは名前で比べる(鍋つゆと味噌はちがう)", () => {
  assert.equal(lookupFood("ミツカン 濃厚みそ鍋つゆ 750g")?.k[0], "鍋つゆ");
  assert.equal(sameItem("ミツカン 濃厚みそ鍋つゆ 750g", "ひかり味噌 円熟こうじみそ 750g"), false);
  assert.equal(sameItem("味噌", "ひかり味噌 円熟こうじみそ 750g"), true);
  assert.equal(sameItem("明治 おいしい牛乳", "明治 おいしい牛乳 1000ml"), true);
  assert.equal(sameItem("牛乳", "明治 おいしい牛乳"), true);
});
