// お知らせ(プッシュ通知)の登録まわり
import { supabase } from "./supabase";

export const pushSupported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const isIOS = () =>
  typeof navigator !== "undefined" &&
  (/iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
/** ホーム画面から開いているか */
export const isStandalone = () =>
  typeof window !== "undefined" &&
  (window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true);

export const registerSW = () => ("serviceWorker" in navigator ? navigator.serviceWorker.register("/sw.js") : Promise.resolve(null));

const toU8 = (b64u: string) => {
  const s = atob(b64u.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64u.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/** この端末の見分け用の名前(例:iPhone・kaioki.mj-works.jp) */
export function deviceLabel() {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1) ? "iPad"
    : /Android/.test(ua) ? "Android" : /Mac/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : "その他";
  return `${os}・${location.host}`;
}

export type MySub = { id: string; endpoint: string; device: string | null; hour: number; created_at: string; last_sent: string | null };
/** 自分の受け取り先の一覧 */
export async function listMySubs() {
  const { data } = await supabase.from("push_subscriptions").select("id,endpoint,device,hour,created_at,last_sent").eq("enabled", true).order("created_at");
  return (data ?? []) as MySub[];
}
export const removeSub = (id: string) => supabase.from("push_subscriptions").delete().eq("id", id);
/** 名前がまだ入っていない登録に、この端末の名前を入れる */
export const tagDevice = (endpoint: string) =>
  supabase.from("push_subscriptions").update({ device: deviceLabel() }).eq("endpoint", endpoint).is("device", null);

/** このスマホの登録(なければ null) */
export async function currentSub() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return reg ? reg.pushManager.getSubscription() : null;
}

/** お知らせをオンにする(ボタンを押したときに呼ぶ:最初に許可を聞く) */
export async function enablePush(householdId: string, hour: number) {
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("denied");
  const reg = (await registerSW()) ?? (await navigator.serviceWorker.ready);
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { data, error } = await supabase.functions.invoke("notify", { body: { action: "pubkey" } });
    if (error || !data?.publicKey) throw error ?? new Error("公開鍵を取得できませんでした");
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toU8(data.publicKey) });
  }
  const j = sub.toJSON();
  const { error } = await supabase.from("push_subscriptions").upsert(
    { household_id: householdId, endpoint: sub.endpoint, p256dh: j.keys!.p256dh, auth: j.keys!.auth, hour, enabled: true, device: deviceLabel() },
    { onConflict: "endpoint" },
  );
  if (error) throw error;
  return sub;
}

/** 登録の状態(時間)を読む */
export async function readSetting(endpoint: string) {
  const { data } = await supabase.from("push_subscriptions").select("hour,enabled").eq("endpoint", endpoint).maybeSingle();
  return data as { hour: number; enabled: boolean } | null;
}
export const setHour = (endpoint: string, hour: number) =>
  supabase.from("push_subscriptions").update({ hour, last_sent: null }).eq("endpoint", endpoint);

/** お知らせをオフにする */
export async function disablePush() {
  const sub = await currentSub();
  if (!sub) return;
  await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
  await sub.unsubscribe();
}

/** いますぐテストで送る */
export async function testPush() {
  const { data, error } = await supabase.functions.invoke("notify", { body: { action: "test" } });
  if (error) throw error;
  return data as { sent: number; results: { status: number; host: string; text: string }[] };
}
