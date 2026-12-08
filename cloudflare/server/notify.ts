// 期限のお知らせ(前の Supabase の notify 関数 + pg_cron)
// ・毎時0分に Cloudflare の Cron Triggers が runCron を呼ぶ
// ・鍵(VAPID)は app_config に保存。Supabase から移した鍵をそのまま使うので、登録済みのスマホにも届く
import type { D1Database } from "./env";
import type { Session } from "./auth";
import { buildDigest, jstNow, type DigestItem } from "./notify-core";
import { nowIso } from "./util";

type Sub = { id: string; user_id: string; household_id: string; endpoint: string; p256dh: string; auth: string };
type Keys = { privateKey: string; publicKey: string };

async function getConfig(db: D1Database) {
  const { results } = await db.prepare("select key, value from app_config").all<{ key: string; value: string }>();
  return Object.fromEntries(results.map((r) => [r.key, r.value])) as Record<string, string>;
}
const setConfig = (db: D1Database, k: string, v: string) =>
  db.prepare("insert into app_config (key, value) values (?, ?) on conflict (key) do update set value = excluded.value").bind(k, v).run();

export async function getKeys(db: D1Database, cfg?: Record<string, string>): Promise<Keys> {
  cfg ??= await getConfig(db);
  if (cfg.vapid_private && cfg.vapid_public) return { privateKey: cfg.vapid_private, publicKey: cfg.vapid_public };
  const { generateVAPIDKeys } = await import("web-push-neo"); // ESM だけのライブラリなので、使うときに読み込む
  const k = await generateVAPIDKeys();
  // 同時に作られても、先に保存された方を使う
  await db.prepare("insert or ignore into app_config (key, value) values ('vapid_private', ?)").bind(k.privateKey).run();
  await db.prepare("insert or ignore into app_config (key, value) values ('vapid_public', ?)").bind(k.publicKey).run();
  const again = await getConfig(db);
  return { privateKey: again.vapid_private, publicKey: again.vapid_public };
}

/** 1台に送る。もう使えない登録(404/410)は消す */
async function send(db: D1Database, sub: Sub, payload: Record<string, unknown>, keys: Keys) {
  const { generateRequestDetails } = await import("web-push-neo");
  const r = await generateRequestDetails(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    JSON.stringify(payload),
    { vapidDetails: { subject: "mailto:contact@mj-works.jp", ...keys }, TTL: 6 * 3600, urgency: "normal" },
  );
  const res = await fetch(r.endpoint, { method: r.method, headers: r.headers, body: r.body as BodyInit });
  const host = new URL(sub.endpoint).host;
  const text = res.status >= 300 ? (await res.text().catch(() => "")).slice(0, 200) : "";
  if (res.status >= 300) console.error("push failed", res.status, host, text);
  if (res.status === 404 || res.status === 410) await db.prepare("delete from push_subscriptions where id = ?").bind(sub.id).run();
  return { status: res.status, host, text };
}

async function digestFor(db: D1Database, householdId: string, today: string, tomorrow: string) {
  const { results } = await db.prepare("select name, due, low_at, qty from items where household_id = ?").bind(householdId).all<DigestItem>();
  return buildDigest(results, today, tomorrow);
}

/** いますぐ自分のスマホに送る(設定画面の「テスト」) */
export async function sendTest(db: D1Database, s: Session) {
  const k = await getKeys(db);
  const { results: subs } = await db.prepare("select * from push_subscriptions where user_id = ? and enabled = 1").bind(s.user.id).all<Sub>();
  const { today, tomorrow } = jstNow();
  const results: { status: number; host: string; text: string }[] = [];
  for (const sub of subs) {
    const d = await digestFor(db, sub.household_id, today, tomorrow);
    results.push(await send(db, sub, d ?? { title: "お知らせのテスト", body: "届きました!いま急ぐものはありません" }, k));
  }
  return { sent: results.length, results };
}

/** 毎時0分:その時間に届けたいスマホへ送る */
export async function runCron(db: D1Database) {
  try {
    const k = await getKeys(db);
    const { today, tomorrow, hour } = jstNow();
    const { results: subs } = await db.prepare("select * from push_subscriptions where enabled = 1 and hour = ? and (last_sent is null or last_sent < ?)")
      .bind(hour, today).all<Sub>();
    const cache = new Map<string, Awaited<ReturnType<typeof digestFor>>>();
    let sent = 0;
    for (const s of subs) {
      if (!cache.has(s.household_id)) cache.set(s.household_id, await digestFor(db, s.household_id, today, tomorrow));
      const d = cache.get(s.household_id);
      try {
        if (d) { await send(db, s, { ...d, url: "/" }, k); sent++; }
      } catch (e) {
        console.error("push error", e);
      }
      await db.prepare("update push_subscriptions set last_sent = ? where id = ?").bind(today, s.id).run();
    }
    await setConfig(db, "cron_last_run", nowIso());
    await setConfig(db, "cron_last_status", "succeeded");
    await db.prepare("delete from app_config where key = 'cron_last_error'").run();
    return { hour, checked: subs.length, sent };
  } catch (e) {
    await setConfig(db, "cron_last_run", nowIso()).catch(() => {});
    await setConfig(db, "cron_last_status", "failed").catch(() => {});
    await setConfig(db, "cron_last_error", String((e as Error)?.message ?? e).slice(0, 200)).catch(() => {});
    throw e;
  }
}

/** 古い記録のおそうじ(毎時) */
export async function cleanup(db: D1Database) {
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  await db.batch([
    db.prepare("delete from sessions where expires_at < ?").bind(nowIso()),
    db.prepare("delete from auth_attempts where at < ?").bind(ago(86400_000)),
    db.prepare("delete from jan_calls where at < ?").bind(ago(10 * 60_000)),
    db.prepare("delete from mfa_factors where status = 'unverified' and created_at < ?").bind(ago(86400_000)),
    db.prepare("delete from password_resets where expires_at < ?").bind(nowIso()),
    db.prepare("delete from email_confirmations where expires_at < ?").bind(nowIso()),
    // 7日たっても確認されなかった登録は消す(ログインできないので、ほかのデータは無い)
    db.prepare("delete from users where email_verified_at is null and created_at < ?").bind(ago(7 * 86400_000)),
  ]);
}
