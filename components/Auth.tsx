"use client";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";
import { isIOS, isStandalone } from "@/lib/push";

import { useEffect, useState } from "react";
import { api } from "@/lib/backend";

/** サーバーのエラー(英語)を、利用者向けの日本語にする */
const ERRORS: [RegExp, string][] = [
  [/Invalid login credentials/i, "メールアドレスかパスワードが違います"],
  [/User already registered|already been registered/i, "このメールアドレスはすでに登録されています。「ログイン」から入ってください"],
  [/Password should be at least/i, "パスワードは6文字以上にしてください"],
  [/weak|pwned|easy to guess/i, "このパスワードは推測されやすいので、別のものにしてください"],
  [/Email not confirmed/i, "メールアドレスの確認がまだです。届いたメールのリンクを開いてから、ログインしてください"],
  [/Confirmation link is invalid/i, "このリンクは使えません。期限(24時間)が過ぎたか、すでに使われています"],
  [/invalid.*email|Unable to validate email|email address.*invalid/i, "メールアドレスの形が正しくないようです"],
  [/Email address not authorized/i, "今はこのメールアドレスに確認メールを送れません。時間をおいて試すか、招待してくれた人に知らせてください"],
  [/rate limit|too many|security purposes/i, "短い時間に何度も試したため、少し待つ必要があります。数分後にもう一度試してください"],
  [/Signups not allowed|signup.*disabled/i, "今は新しいアカウントを作れません"],
  [/not configured|mail_not_ready/i, "今はメールを送れません。招待してくれた人(またはアプリの管理者)に知らせてください"],
  [/Failed to send email/i, "メールを送れませんでした。時間をおいてもう一度試してください"],
  [/fetch|network|Failed to/i, "通信できませんでした。電波のよいところで、もう一度試してください"],
];
/** 確認メールのリンクを開いたあとにもどる画面(招待の合言葉もいっしょに) */
function returnTo() {
  try {
    if (window.location.pathname.startsWith("/touroku")) {
      const c = localStorage.getItem("food-stock-dict-invite");
      return "/touroku" + (c ? `?c=${encodeURIComponent(c)}` : "");
    }
    const inv = localStorage.getItem("food-stock-pending-invite");
    return "/" + (inv ? `?invite=${encodeURIComponent(inv)}` : "");
  } catch { return "/"; }
}

export const ja = (m: string) => ERRORS.find(([re]) => re.test(m))?.[1] ?? "うまくいきませんでした。時間をおいてもう一度試してください";

export default function Auth({ hasInvite, title, lead, start }: { hasInvite: boolean; title?: string; lead?: string; start?: "login" | "signup" }) {
  const [mode, setMode] = useState<"login" | "signup" | "forgot">(start ?? (hasInvite ? "signup" : "login"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [iosSafari, setIosSafari] = useState(false);
  const [unconfirmed, setUnconfirmed] = useState(false); // 確認メールを送りなおすボタンを出す
  useEffect(() => { setIosSafari(isIOS() && !isStandalone()); }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setInfo(""); setUnconfirmed(false);
    if (mode === "forgot") {
      setBusy(true);
      const r = await api.auth.resetPasswordForEmail(email.trim());
      setBusy(false);
      if (r.error) { setErr(ja(r.error.message)); return; }
      setInfo("登録されているメールアドレスなら、パスワード再設定のメールを送りました。メールのリンクを30分以内に開いてください。届かないときは迷惑メールフォルダも見てください。");
      return;
    }
    if (mode === "signup" && !agree) { setErr("利用規約とプライバシーポリシーへの同意が必要です"); return; }
    setBusy(true);
    const res = mode === "login"
      ? await api.auth.signInWithPassword({ email: email.trim(), password })
      : await api.auth.signUp({ email: email.trim(), password, options: { data: { display_name: name.trim() }, next: returnTo() } });
    setBusy(false);
    if (res.error) {
      setErr(ja(res.error.message));
      if (/Email not confirmed/i.test(res.error.message)) setUnconfirmed(true);
      return;
    }
    if (mode === "signup" && !res.data.session) {
      setMode("login");
      setInfo("確認メールを送りました。メールのリンクを開くと登録が完了します(24時間以内)。届かないときは迷惑メールフォルダも見てください。");
    }
  };

  const resend = async () => {
    setErr(""); setInfo("");
    setBusy(true);
    const r = await api.auth.resendConfirmation({ email: email.trim(), password, next: returnTo() });
    setBusy(false);
    if (r.error) { setErr(ja(r.error.message)); return; }
    setUnconfirmed(false);
    setInfo("確認メールをもう一度送りました。メールのリンクを開いてから、ログインしてください。届かないときは迷惑メールフォルダも見てください。");
  };

  return (
    <div className="center">
      <form className="card auth" onSubmit={submit}>
        <div className="logo"><Ico h={iconSvg("can", 56)} /></div>
        <h1>{title ?? "かいおき"}</h1>
        <p className="lead">{lead ?? (hasInvite ? "家族から招待されています。\nアカウントを作ると同じストックを使えます。" : "家族みんなで、食品の期限とストックを管理")}</p>
        {mode !== "forgot" && <div className="seg">
          <button type="button" className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setErr(""); setInfo(""); setUnconfirmed(false); }}>ログイン</button>
          <button type="button" className={mode === "signup" ? "on" : ""} onClick={() => { setMode("signup"); setErr(""); setInfo(""); }}>はじめての方</button>
        </div>}
        {err && <div className="err">{err}</div>}
        {info && <div className="info">{info}</div>}
        {mode === "signup" && (
          <div className="f"><label>表示名(家族や仲間に見える名前)</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例:かず" maxLength={20} required /></div>
        )}
        <div className="f"><label>メールアドレス</label>
          <input type="email" inputMode="email" autoComplete="email" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        {mode === "forgot" && (
          <p className="auth-note" style={{ marginTop: 0 }}>登録したメールアドレスを入れてください。新しいパスワードを決めるためのリンクをメールで送ります。</p>
        )}
        {mode !== "forgot" && <div className="f"><label>パスワード{mode === "signup" ? "(6文字以上・ほかで使っていないもの)" : ""}</label>
          <div className="pw">
            <input type={show ? "text" : "password"} autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6}
              autoCapitalize="none" value={password} onChange={(e) => setPassword(e.target.value)} required />
            <button type="button" className="pw-eye" onClick={() => setShow(!show)} aria-label={show ? "パスワードを隠す" : "パスワードを表示"}>
              {show ? "隠す" : "表示"}
            </button>
          </div>
        </div>}
        {mode === "signup" && (
          <label className="agree">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
            <span><a href="/terms" target="_blank" rel="noopener">利用規約</a>と<a href="/privacy" target="_blank" rel="noopener">プライバシーポリシー</a>に同意します</span>
          </label>
        )}
        <button className="save" disabled={busy}>{busy ? "…" : mode === "login" ? "ログイン" : mode === "signup" ? "アカウントを作る" : "再設定のメールを送る"}</button>
        {mode === "login" && unconfirmed && (
          <button type="button" className="save" style={{ marginTop: 8, background: "var(--sub)" }} disabled={busy} onClick={resend}>確認メールをもう一度送る</button>
        )}
        {mode === "login" && (
          <p className="auth-note"><a href="#" onClick={(e) => { e.preventDefault(); setMode("forgot"); setErr(""); setInfo(""); }}>パスワードを忘れたとき</a></p>
        )}
        {mode === "forgot" && (
          <p className="auth-note"><a href="#" onClick={(e) => { e.preventDefault(); setMode("login"); setErr(""); setInfo(""); }}>ログインにもどる</a></p>
        )}
        {iosSafari && (
          <p className="auth-note">📱 iPhoneでホーム画面に追加して使う場合、ホーム画面のアプリはSafariとは別にログインが必要です。追加したあと、もう一度ログインしてください。</p>
        )}
        <p className="auth-links"><a href="/terms" target="_blank" rel="noopener">利用規約</a>・<a href="/privacy" target="_blank" rel="noopener">プライバシーポリシー</a></p>
      </form>
    </div>
  );
}
