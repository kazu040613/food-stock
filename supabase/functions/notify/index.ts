// 期限のお知らせを送る関数
// - action "pubkey": ブラウザがお知らせを登録するための公開鍵を返す(はじめて呼ばれたときに鍵を作る)
// - action "cron"  : 毎時0分に呼ばれ、その時間に届けたいスマホへ送る(合言葉が必要)
// - action "test"  : ログイン中の人のスマホに、いますぐ送る
// - action "health": 定期チェック用。毎時のお知らせが動いているか(個人のデータは返さない)
import { createClient } from "npm:@supabase/supabase-js@2";
import { generateRequestDetails, generateVAPIDKeys } from "npm:web-push-neo@0.1.2";
import { buildDigest, jstNow, type DigestItem } from "./core.ts";

const SECRET = (() => {
  try { return JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}").default as string | undefined; } catch { return undefined; }
})() ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(Deno.env.get("SUPABASE_URL")!, SECRET, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });

type Sub = { id: string; user_id: string; household_id: string; endpoint: string; p256dh: string; auth: string };

async function getConfig(): Promise<Record<string, string>> {
  const { data, error } = await admin.rpc("push_config");
  if (error) throw error;
  return (data ?? {}) as Record<string, string>;
}
async function getKeys(cfg: Record<string, string>) {
  if (cfg.vapid_private && cfg.vapid_public) return { privateKey: cfg.vapid_private, publicKey: cfg.vapid_public };
  const k = await generateVAPIDKeys();
  await admin.rpc("push_set_config", { k: "vapid_private", v: k.privateKey });
  await admin.rpc("push_set_config", { k: "vapid_public", v: k.publicKey });
  cfg.vapid_private = k.privateKey; cfg.vapid_public = k.publicKey;
  return k;
}

/** 1台に送る。もう使えない登録(404/410)は消す */
async function send(sub: Sub, payload: Record<string, unknown>, keys: { privateKey: string; publicKey: string }) {
  const r = await generateRequestDetails(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    JSON.stringify(payload),
    { vapidDetails: { subject: "mailto:contact@mj-works.jp", ...keys }, TTL: 6 * 3600, urgency: "normal" },
  );
  const res = await fetch(r.endpoint, { method: r.method, headers: r.headers, body: r.body });
  const text = res.status >= 300 ? (await res.text().catch(() => "")).slice(0, 200) : "";
  if (res.status >= 300) console.error("push failed", res.status, new URL(sub.endpoint).host, text);
  if (res.status === 404 || res.status === 410) await admin.from("push_subscriptions").delete().eq("id", sub.id);
  return { status: res.status, host: new URL(sub.endpoint).host, text };
}

async function digestFor(householdId: string, today: string, tomorrow: string) {
  const { data, error } = await admin.from("items").select("name,due,low_at,qty").eq("household_id", householdId);
  if (error) throw error;
  return buildDigest((data ?? []) as DigestItem[], today, tomorrow);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const { action } = await req.json().catch(() => ({ action: "" }));
    const cfg = await getConfig();

    if (action === "pubkey") {
      const k = await getKeys(cfg);
      return json({ publicKey: k.publicKey });
    }

    if (action === "health") {
      const { data, error } = await admin.rpc("app_health");
      if (error) return json({ ok: false, error: error.message }, 500);
      return json({ ok: true, ...(data as Record<string, unknown>), vapid: Boolean(cfg.vapid_public) });
    }

    if (action === "test") {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
      const { data: u } = await admin.auth.getUser(token);
      if (!u?.user) return json({ error: "ログインが必要です" }, 401);
      const k = await getKeys(cfg);
      const { data: subs } = await admin.from("push_subscriptions").select("*").eq("user_id", u.user.id).eq("enabled", true);
      const { today, tomorrow } = jstNow();
      const results: { status: number; host: string; text: string }[] = [];
      for (const s of (subs ?? []) as Sub[]) {
        const d = await digestFor(s.household_id, today, tomorrow);
        results.push(await send(s, d ?? { title: "お知らせのテスト", body: "届きました!いま急ぐものはありません" }, k));
      }
      return json({ sent: results.length, results });
    }

    if (action === "cron") {
      if (!cfg.cron_token || req.headers.get("x-cron-token") !== cfg.cron_token) return json({ error: "forbidden" }, 403);
      const k = await getKeys(cfg);
      const { today, tomorrow, hour } = jstNow();
      const { data: subs, error } = await admin.from("push_subscriptions").select("*")
        .eq("enabled", true).eq("hour", hour).or(`last_sent.is.null,last_sent.lt.${today}`);
      if (error) throw error;
      const cache = new Map<string, Awaited<ReturnType<typeof digestFor>>>();
      let sent = 0;
      for (const s of (subs ?? []) as Sub[]) {
        if (!cache.has(s.household_id)) cache.set(s.household_id, await digestFor(s.household_id, today, tomorrow));
        const d = cache.get(s.household_id);
        if (d) { await send(s, { ...d, url: "/" }, k); sent++; }
        await admin.from("push_subscriptions").update({ last_sent: today }).eq("id", s.id);
      }
      return json({ hour, checked: subs?.length ?? 0, sent });
    }

    return json({ error: "unknown action" }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: String((e as Error)?.message ?? e) }, 500);
  }
});
