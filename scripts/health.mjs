// 本番の定期チェック(GitHub Actions から毎日実行)。問題があれば失敗で終わる → GitHub からメールが届く
import { chromium } from "playwright";

const SITE = process.env.SITE_URL ?? "https://kaioki.mj-works.jp";
const FN = process.env.FN_URL ?? `${SITE}/api/fn`;
const H = { "content-type": "application/json", "x-kaioki": "1" };
/** サーバーの答えは { data: ... } に包まれている */
const body = async (r) => { const j = await r.json(); return j?.data ?? j?.error ?? j; };
const problems = [];
const ok = (m) => console.log("✅ " + m);
const ng = (m) => { console.log("❌ " + m); problems.push(m); };

async function check(name, fn) {
  try { const r = await fn(); if (r === false) ng(name); else ok(name + (typeof r === "string" ? `:${r}` : "")); }
  catch (e) { ng(`${name}:${e.message ?? e}`); }
}
const get = (path) => fetch(SITE + path, { redirect: "manual", signal: AbortSignal.timeout(20000) });

// 1. ページが開けるか
for (const [path, must] of [["/", "かいおき"], ["/touroku", "辞書"], ["/terms", "利用規約"], ["/privacy", "プライバシー"]]) {
  await check(`ページ ${path}`, async () => {
    const r = await get(path);
    if (r.status !== 200) throw new Error(`HTTP ${r.status}`);
    const t = await r.text();
    if (!t.includes(must)) throw new Error(`「${must}」が見つからない`);
  });
}
for (const path of ["/sw.js", "/manifest.webmanifest", "/icon-192.png", "/badge-96.png"]) {
  await check(`ファイル ${path}`, async () => { const r = await get(path); if (r.status !== 200) throw new Error(`HTTP ${r.status}`); });
}

// 2. サーバーの関数
await check("お知らせの関数(鍵)", async () => {
  const r = await fetch(`${FN}/notify`, { method: "POST", headers: H, body: '{"action":"pubkey"}', signal: AbortSignal.timeout(30000) });
  const j = await body(r);
  if (!j.publicKey) throw new Error(`HTTP ${r.status} ${JSON.stringify(j).slice(0, 120)}`);
});
await check("商品情報の関数(ログインなしは断る)", async () => {
  const r = await fetch(`${FN}/jan`, { method: "POST", headers: H, body: '{"code":"2000000000008"}', signal: AbortSignal.timeout(30000) });
  if (r.status !== 401) throw new Error(`HTTP ${r.status}(401のはず)`);
});

await check("商品情報API(キーと接続)", async () => {
  const r = await fetch(`${FN}/jan`, { method: "POST", headers: H, body: '{"selftest":true,"force":true}', signal: AbortSignal.timeout(30000) });
  const j = await body(r);
  if (j.off) return "使わない設定";
  if (!j.ok) throw new Error(j.reason ?? `HTTP ${r.status}`);
  return j.name;
});

// 3. 毎時のお知らせ(cron)が動いているか
await check("毎時のお知らせ", async () => {
  const r = await fetch(`${FN}/notify`, { method: "POST", headers: H, body: '{"action":"health"}', signal: AbortSignal.timeout(30000) });
  const h = await body(r);
  if (!h.ok) throw new Error(h.error ?? `HTTP ${r.status}`);
  if (!h.cron_active) throw new Error("定期実行が止まっている");
  const age = (Date.now() - new Date(h.cron_last_run).getTime()) / 60000;
  if (!h.cron_last_run || age > 75) throw new Error(`最後の実行が${Math.round(age)}分前`);
  if (h.cron_last_status !== "succeeded") throw new Error(`最後の実行が失敗:${h.cron_last_status}`);
  if (h.http_status != null && h.http_status !== 200) throw new Error(`notify の応答 ${h.http_status} ${h.http_error ?? ""}`);
  return `${Math.round(age)}分前に実行・応答${h.http_status ?? "記録なし"}`;
});

// 4. 実際のブラウザで開いて、エラーが出ないか
const browser = await chromium.launch(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {});
for (const path of ["/", "/touroku"]) {
  await check(`画面 ${path}`, async () => {
    const pg = await browser.newPage({ viewport: { width: 390, height: 800 } });
    const errs = [];
    pg.on("pageerror", (e) => errs.push(e.message));
    await pg.goto(SITE + path, { waitUntil: "networkidle", timeout: 40000 });
    await pg.waitForSelector("input[type=email]", { timeout: 20000 }); // ログイン画面が出る
    await pg.close();
    if (errs.length) throw new Error(errs.join(" / ").slice(0, 300));
  });
}
await browser.close();

console.log(problems.length ? `\n${problems.length}件の問題があります` : "\nすべて正常です");
if (problems.length) process.exit(1);
