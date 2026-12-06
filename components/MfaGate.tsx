"use client";
// ログイン直後:2段階認証を登録している人には、6桁のコードを聞く(入れるまで中身は見せない)
import { useCallback, useEffect, useRef, useState } from "react";
import { isConfigured, supabase } from "@/lib/supabase";
import { listTotp, mfaState, verifyCode } from "@/lib/mfa";
import { isOnline } from "@/lib/offline";
import Spinner from "./Spinner";

/** ページ全体を包む。ログインしていないときは何もしない(各画面のログインがそのまま出る) */
export default function MfaGate({ children }: { children: React.ReactNode }) {
  const [st, setSt] = useState<"check" | "code" | "ok">("check");
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [factor, setFactor] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isConfigured) { setUserId(null); return; }
    supabase.auth.getSession().then(({ data }) => setUserId(data.session?.user.id ?? null));
    const { data } = supabase.auth.onAuthStateChange((ev, s) => {
      setUserId(s?.user.id ?? null);
      if (ev === "SIGNED_IN") setSt("check");
    });
    return () => data.subscription.unsubscribe();
  }, []);

  const check = useCallback(async () => {
    // 電波がないときは確かめられないので、そのまま(見るだけの画面になる)
    if (!isOnline()) { setSt("ok"); return; }
    const s = await mfaState();
    if (s.current === "aal2") { setSt("ok"); return; } // もうコードを入れてある
    // スマホに残っている古いログイン情報だと「未登録」に見えることがあるので、登録の有無はサーバーに聞く
    const fs = await listTotp();
    if (!fs.length) { setSt("ok"); return; }
    setFactor(fs[0].id);
    setSt("code");
  }, []);

  useEffect(() => {
    if (userId === undefined) return;
    if (userId === null) { setSt("ok"); return; }
    check();
  }, [check, userId, st === "check"]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (st === "code") setTimeout(() => inputRef.current?.focus(), 100); }, [st]);

  const submit = async (c = code) => {
    if (!factor || busy) return;
    if (!/^\d{6}$/.test(c)) { setErr("6桁の数字を入れてください"); return; }
    setBusy(true); setErr("");
    const e = await verifyCode(factor, c);
    setBusy(false);
    if (e) { setErr(e); setCode(""); inputRef.current?.focus(); return; }
    setSt("ok");
  };

  if (st === "check") return <Spinner />;
  if (st === "ok") return <>{children}</>;
  return (
    <div className="center">
      <div className="card auth mfa-card">
        <div className="logo">🔐</div>
        <h1>確認コードを入れてください</h1>
        <p className="lead">認証アプリ(Google Authenticator など)の<br />「かいおき」に出ている6桁の数字です</p>
        <input ref={inputRef} className="mfa-code" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
          placeholder="000000" value={code} aria-label="6桁の確認コード"
          onChange={(e) => {
            const v = e.target.value.replace(/\D/g, "").slice(0, 6);
            setCode(v); setErr("");
            if (v.length === 6) submit(v);
          }}
          onKeyDown={(e) => { if (e.key === "Enter") submit(); }} />
        {err && <div className="mfa-err">{err}</div>}
        <button className="save" disabled={busy || code.length !== 6} onClick={() => submit()}>{busy ? "確認中…" : "確認する"}</button>
        <button className="mfa-out" onClick={() => supabase.auth.signOut()}>ログアウトする</button>
        <p className="mfa-help">スマホをなくしてコードが分からないときは、運営(MJ Works)に連絡してください</p>
      </div>
    </div>
  );
}
