"use client";
import Ico from "./Ico";
import { withIcons } from "@/lib/icons";

import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";

/** はじめての人:世帯を作る or 招待コードで参加する */
export default function Setup({ session, invite, onDone }: {
  session: Session; invite: string | null; onDone: (householdId: string) => void;
}) {
  const metaName = (session.user.user_metadata?.display_name as string) || "";
  const [displayName, setDisplayName] = useState(metaName);
  const [houseName, setHouseName] = useState("わが家");
  const [code, setCode] = useState(invite ?? "");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const create = async () => {
    setErr(""); setBusy(true);
    const { data, error } = await supabase.rpc("create_household", { p_name: houseName, p_display_name: displayName });
    setBusy(false);
    if (error) setErr("世帯を作れませんでした:" + error.message);
    else onDone(data as string);
  };
  const join = async () => {
    const c = code.trim().replace(/.*invite=/, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    if (!c) return;
    setErr(""); setBusy(true);
    const { data, error } = await supabase.rpc("join_household", { p_code: c, p_display_name: displayName });
    setBusy(false);
    if (error) setErr(error.message.includes("invalid") ? "招待コードが見つかりません。コードが正しいか、作り直されていないか確認してください" : "参加できませんでした:" + error.message);
    else onDone(data as string);
  };

  return (
    <div className="center">
      <div className="card auth">
        <div className="logo"><Ico h={withIcons("🏠", 56)} /></div>
        <h1>{invite ? "家族の世帯に参加" : "はじめに世帯を作りましょう"}</h1>
        <p className="lead">同じ世帯のメンバーは、同じストックを見たり編集したりできます。</p>
        {err && <div className="err">{err}</div>}
        <div className="f"><label>あなたの表示名</label>
          <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="例:かず" /></div>

        {invite ? (
          <>
            <button className="save" onClick={join} disabled={busy}>この世帯に参加する</button>
            <div className="or">または</div>
            <button className="save" style={{ background: "var(--soft)", color: "var(--ink)" }} onClick={create} disabled={busy}>自分で新しい世帯を作る</button>
          </>
        ) : (
          <>
            <div className="f"><label>世帯の名前</label>
              <input value={houseName} onChange={(e) => setHouseName(e.target.value)} /></div>
            <button className="save" onClick={create} disabled={busy}>世帯を作って始める</button>
            <div className="or">招待コードを持っている</div>
            <div className="f"><input className="code-input" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false}
              onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="例:K7QM-2XPA-9HTW" /></div>
            <div className="hint" style={{ marginTop: -6, marginBottom: 10 }}>家族の「設定 → 家族を招待」に出ている12文字のコード。リンクを貼ってもOK</div>
            <button className="save" style={{ background: "var(--ink)" }} onClick={join} disabled={busy || !code.trim()}>参加する</button>
          </>
        )}
        <div className="note">ログイン中:{session.user.email} <button className="text-btn" onClick={() => supabase.auth.signOut()}>ログアウト</button></div>
      </div>
    </div>
  );
}
