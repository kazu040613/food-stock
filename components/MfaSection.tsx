"use client";
// 設定画面:2段階認証(認証アプリ)の登録・外す
import { useEffect, useState } from "react";
import { listTotp, removeFactor, startEnroll, verifyCode, type TotpFactor } from "@/lib/mfa";

export default function MfaSection({ toast }: { toast: (m: string) => void }) {
  const [list, setList] = useState<TotpFactor[] | null>(null);
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const reload = () => listTotp().then(setList);
  useEffect(() => { reload(); }, []);

  const begin = async () => {
    setBusy(true); setErr("");
    const r = await startEnroll();
    setBusy(false);
    if ("error" in r) { setErr(r.error); return; }
    setEnroll(r); setCode("");
  };
  const finish = async (c = code) => {
    if (!enroll || busy) return;
    if (!/^\d{6}$/.test(c)) { setErr("6桁の数字を入れてください"); return; }
    setBusy(true); setErr("");
    const e = await verifyCode(enroll.id, c);
    setBusy(false);
    if (e) { setErr(e); setCode(""); return; }
    setEnroll(null); setCode("");
    toast("🔐 2段階認証をオンにしました");
    reload();
  };
  const remove = async (id: string) => {
    if (confirmDel !== id) { setConfirmDel(id); setTimeout(() => setConfirmDel((x) => (x === id ? null : x)), 4000); return; }
    setBusy(true);
    const e = await removeFactor(id);
    setBusy(false); setConfirmDel(null);
    if (e) { toast("⚠️ " + e); return; }
    toast("2段階認証を外しました");
    reload();
  };
  const copy = async (t: string) => {
    try { await navigator.clipboard.writeText(t); toast("コピーしました"); } catch { /* 長押しでコピーしてもらう */ }
  };

  if (list === null) return <div className="mfa-box"><div className="hint">確認中…</div></div>;

  return (
    <div className="mfa-box">
      {list.length > 0 && !enroll && (
        <>
          <div className="mfa-on">✅ オン<small>ログインのとき、パスワードのあとに6桁のコードを聞きます</small></div>
          {list.map((f) => (
            <div key={f.id} className="mfa-factor">
              <div><b>認証アプリ</b><small>{new Date(f.createdAt).toLocaleDateString("ja-JP")} に登録</small></div>
              <button className={"mfa-del" + (confirmDel === f.id ? " on" : "")} disabled={busy} onClick={() => remove(f.id)}>
                {confirmDel === f.id ? "本当に外す" : "外す"}
              </button>
            </div>
          ))}
        </>
      )}

      {list.length === 0 && !enroll && (
        <>
          <p className="hint" style={{ marginTop: 0 }}>
            パスワードに加えて、スマホの認証アプリに出る6桁の数字でログインします。パスワードが知られても、ほかの人は入れません。
          </p>
          <button className="act primary full" disabled={busy} onClick={begin}>{busy ? "準備中…" : "🔐 2段階認証を設定する"}</button>
        </>
      )}

      {enroll && (
        <div className="mfa-enroll">
          <ol>
            <li>スマホに認証アプリ(Google Authenticator など)を入れる</li>
            <li>アプリの「＋」から、下のQRコードを読み取る<br /><small>このスマホで設定するときは、下のコードをタップでコピーして、アプリの「セットアップキーを入力」に貼り付け</small></li>
            <li>アプリに出た6桁の数字を入れる</li>
          </ol>
          {/* QRコードは Supabase が作る SVG */}
          <img className="mfa-qr" src={enroll.qr} alt="認証アプリで読み取るQRコード" />
          <div className="mfa-secret" onClick={() => copy(enroll.secret)}>
            <small>手で入れるとき(タップでコピー)</small>
            <code>{enroll.secret.replace(/(.{4})/g, "$1 ").trim()}</code>
          </div>
          <input className="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="000000"
            value={code} aria-label="6桁の確認コード"
            onChange={(e) => { const v = e.target.value.replace(/\D/g, "").slice(0, 6); setCode(v); setErr(""); if (v.length === 6) finish(v); }} />
          <div className="actions">
            <button className="act primary" disabled={busy || code.length !== 6} onClick={() => finish()}>{busy ? "確認中…" : "オンにする"}</button>
            <button className="act" disabled={busy} onClick={() => { setEnroll(null); setErr(""); }}>やめる</button>
          </div>
        </div>
      )}
      {err && <div className="mfa-err">{err}</div>}
      <p className="hint">スマホをなくすとログインできなくなります。機種変更のときは、先に新しいスマホの認証アプリにも登録してください(アプリの引っ越し機能が使えます)。</p>
    </div>
  );
}
