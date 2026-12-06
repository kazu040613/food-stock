// 2段階認証(認証アプリの6桁コード)まわり。Supabase の MFA(TOTP)を使う
import { supabase } from "./supabase";

export type MfaState = { current: "aal1" | "aal2" | null; next: "aal1" | "aal2" | null };

/** いまのログインの強さ。next が aal2 で current が aal1 なら「コードの入力待ち」 */
export async function mfaState(): Promise<MfaState> {
  try {
    const { data, error } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
    if (error || !data) return { current: null, next: null };
    return { current: data.currentLevel as MfaState["current"], next: data.nextLevel as MfaState["next"] };
  } catch {
    return { current: null, next: null }; // 確かめられないときは止めない(サーバー側の守りはそのまま)
  }
}
export const needsCode = (s: MfaState) => s.current === "aal1" && s.next === "aal2";

export type TotpFactor = { id: string; name: string; createdAt: string };

/** 登録済みの認証アプリ */
export async function listTotp(): Promise<TotpFactor[]> {
  const { data, error } = await supabase.auth.mfa.listFactors().catch(() => ({ data: null, error: true }));
  if (error || !data) return [];
  return data.totp
    .filter((f) => f.status === "verified")
    .map((f) => ({ id: f.id, name: f.friendly_name ?? "認証アプリ", createdAt: f.created_at }));
}

/** Supabase の QR は「data:image/svg+xml;utf-8,<svg…>」の生の文字。# などで切れないように、きちんと変換して画像にする */
function qrSrc(raw: string): string {
  const i = raw.indexOf("<svg");
  return i >= 0 ? "data:image/svg+xml;charset=utf-8," + encodeURIComponent(raw.slice(i)) : raw;
}

/** 登録を始める:QRコード(SVG)と、手で入れる用の文字列を返す。途中でやめた登録は先に片づける */
export async function startEnroll(): Promise<{ id: string; qr: string; secret: string } | { error: string }> {
  const { data: list } = await supabase.auth.mfa.listFactors();
  for (const f of list?.all ?? []) {
    if (f.factor_type === "totp" && f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  }
  const d = new Date();
  const name = `かいおき ${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: name, issuer: "かいおき" });
  if (error || !data) return { error: error?.message ?? "登録を始められませんでした" };
  return { id: data.id, qr: qrSrc(data.totp.qr_code), secret: data.totp.secret };
}

/** 6桁のコードを確かめる(登録の仕上げ・ログイン時の両方) */
export async function verifyCode(factorId: string, code: string): Promise<string | null> {
  const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: code.trim() });
  if (!error) return null;
  return /invalid|expired|mismatch/i.test(error.message) ? "コードが違うか、時間切れです。アプリに出ている今の数字を入れてください" : error.message;
}

/** 認証アプリの登録を外す(2段階認証でログインしているときだけできる) */
export async function removeFactor(factorId: string): Promise<string | null> {
  const { error } = await supabase.auth.mfa.unenroll({ factorId });
  if (error) return /aal2/i.test(error.message) ? "外すには、先に6桁のコードでログインし直してください" : error.message;
  await supabase.auth.refreshSession();
  return null;
}
