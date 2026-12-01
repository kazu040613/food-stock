// お知らせの文面のテスト
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildDigest, jstNow } from "../supabase/functions/notify/core";

const it = (name: string, due: string | null, low = false) => ({ name, due, low_at: low ? "2026-12-01" : null, qty: 1 });

test("急ぐものと残りわずかをまとめる", () => {
  const d = buildDigest([it("牛乳", "2026-12-02"), it("卵", "2026-12-03"), it("豆腐", "2026-11-30"), it("醤油", null, true)], "2026-12-02", "2026-12-03");
  assert.ok(d);
  assert.match(d!.body, /今日まで:牛乳/);
  assert.match(d!.body, /明日まで:卵/);
  assert.match(d!.body, /期限切れ:豆腐/);
  assert.match(d!.body, /残りわずか:醤油/);
});

test("何もなければ送らない", () => {
  assert.equal(buildDigest([it("米", "2027-01-01")], "2026-12-02", "2026-12-03"), null);
});

test("たくさんあるときは「ほかN品」", () => {
  const many = ["a", "b", "c", "d", "e"].map((n) => it(n, "2026-12-02"));
  assert.match(buildDigest(many, "2026-12-02", "2026-12-03")!.body, /ほか2品/);
});

test("日本時間の日付", () => {
  const j = jstNow();
  assert.match(j.today, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(j.hour >= 0 && j.hour < 24);
});
