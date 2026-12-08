"use client";
import Ico from "./Ico";
import Spinner from "./Spinner";
import { iconSvg } from "@/lib/icons";
import { useEffect, useState } from "react";
import { api } from "@/lib/backend";
import { ja } from "./Auth";

/** メールのリンク(/reset#合言葉)から開く、新しいパスワードを決める画面 */
export default function ResetPassword() {
  const [token, setToken] = useState("");
  const [valid, setValid] = useState<boolean | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const t = window.location.hash.replace(/^#/, "");
    // 合言葉をアドレス欄・履歴に残さない
    window.history.replaceState(null, "", window.location.pathname);
    setToken(t);
    if (!t) { setValid(false); return; }
    api.auth.checkResetToken(t).then((r) => {
      if (r.error) { setErr(ja(r.error.message)); setValid(true); return; } // 通信できないときは、送るときに確かめる
      setValid(Boolean(r.data?.valid));
    });
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    if (password !== password2) { setErr("2つのパスワードが同じではありません"); return; }
    setBusy(true);
    const r = await api.auth.resetPassword({ token, password });
    setBusy(false);
    if (r.error) {
      if (/invalid or has expired/i.test(r.error.message)) { setValid(false); return; }
      setErr(ja(r.error.message));
      return;
    }
    setDone(true);
    setTimeout(() => window.location.replace("/"), 1500);
  };

  return (
    <div className="center">
      <form className="card auth" onSubmit={submit}>
        <div className="logo"><Ico h={iconSvg("can", 56)} /></div>
        <h1>パスワードの再設定</h1>
        {valid === undefined && <Spinner />}
        {valid === false && (
          <>
            <div className="err">このリンクは使えません。期限(30分)が過ぎたか、すでに使われています。</div>
            <p className="auth-note">ログイン画面の「パスワードを忘れたとき」から、もう一度メールを送ってください。</p>
            <a className="save" href="/" style={{ display: "block", textAlign: "center" }}>ログイン画面へ</a>
          </>
        )}
        {valid && done && <div className="info">新しいパスワードにしました。アプリを開きます…</div>}
        {valid && !done && (
          <>
            <p className="lead">新しいパスワードを決めてください。</p>
            {err && <div className="err">{err}</div>}
            <div className="f"><label>新しいパスワード(6文字以上・ほかで使っていないもの)</label>
              <div className="pw">
                <input type={show ? "text" : "password"} autoComplete="new-password" minLength={6} autoCapitalize="none"
                  value={password} onChange={(e) => setPassword(e.target.value)} required />
                <button type="button" className="pw-eye" onClick={() => setShow(!show)} aria-label={show ? "パスワードを隠す" : "パスワードを表示"}>
                  {show ? "隠す" : "表示"}
                </button>
              </div>
            </div>
            <div className="f"><label>もう一度(確認)</label>
              <input type={show ? "text" : "password"} autoComplete="new-password" minLength={6} autoCapitalize="none"
                value={password2} onChange={(e) => setPassword2(e.target.value)} required />
            </div>
            <button className="save" disabled={busy}>{busy ? "…" : "このパスワードにする"}</button>
            <p className="auth-note">ほかのスマホやパソコンでのログインは、すべてログアウトされます。</p>
          </>
        )}
      </form>
    </div>
  );
}
