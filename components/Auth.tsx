"use client";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

const ERRORS: Record<string, string> = {
  "Invalid login credentials": "メールアドレスかパスワードが違います",
  "User already registered": "このメールアドレスはすでに登録されています。「ログイン」から入ってください",
  "Password should be at least 6 characters.": "パスワードは6文字以上にしてください",
  "Email not confirmed": "メール確認が必要な設定になっています。Supabase の「Confirm email」をオフにしてください",
  "Email address not authorized": "メール確認が必要な設定になっています。Supabase の「Confirm email」をオフにしてください",
};
const ja = (m: string) => ERRORS[m] ?? Object.entries(ERRORS).find(([k]) => m.includes(k))?.[1] ?? m;

export default function Auth({ hasInvite, title, lead }: { hasInvite: boolean; title?: string; lead?: string }) {
  const [mode, setMode] = useState<"login" | "signup">(hasInvite ? "signup" : "login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    const res = mode === "login"
      ? await supabase.auth.signInWithPassword({ email, password })
      : await supabase.auth.signUp({ email, password, options: { data: { display_name: name.trim() } } });
    setBusy(false);
    if (res.error) { setErr(ja(res.error.message)); return; }
    if (mode === "signup" && !res.data.session) {
      setErr("登録はできましたが、ログインできませんでした。Supabase の「Confirm email」がオフになっているか確認してください。");
    }
  };

  return (
    <div className="center">
      <form className="card auth" onSubmit={submit}>
        <div className="logo"><Ico h={iconSvg("can", 56)} /></div>
        <h1>{title ?? "おうち食品ストック"}</h1>
        <p className="lead">{lead ?? (hasInvite ? "家族から招待されています。\nアカウントを作ると同じストックを使えます。" : "家族みんなで、食品の期限とストックを管理")}</p>
        <div className="seg">
          <button type="button" className={mode === "login" ? "on" : ""} onClick={() => setMode("login")}>ログイン</button>
          <button type="button" className={mode === "signup" ? "on" : ""} onClick={() => setMode("signup")}>新規登録</button>
        </div>
        {err && <div className="err">{err}</div>}
        {mode === "signup" && (
          <div className="f"><label>表示名(家族に見える名前)</label>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="例:かず" required /></div>
        )}
        <div className="f"><label>メールアドレス</label>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></div>
        <div className="f"><label>パスワード(6文字以上)</label>
          <input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} minLength={6}
            value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
        <button className="save" disabled={busy}>{busy ? "…" : mode === "login" ? "ログイン" : "アカウントを作る"}</button>
      </form>
    </div>
  );
}
