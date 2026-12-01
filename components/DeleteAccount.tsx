"use client";
import { useState } from "react";
import { supabase } from "@/lib/supabase";

/** アカウント削除:説明 →「削除」と入力 → 実行 */
export default function DeleteAccount({ alone }: { alone?: boolean | null }) {
  const [open, setOpen] = useState(false);
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const run = async () => {
    setBusy(true); setErr("");
    const { error } = await supabase.rpc("delete_my_account");
    if (error) { setBusy(false); setErr("削除できませんでした。電波のよいところで、もう一度試してください"); return; }
    try { Object.keys(localStorage).filter((k) => k.startsWith("food-stock")).forEach((k) => localStorage.removeItem(k)); } catch {}
    await supabase.auth.signOut({ scope: "local" });
    window.location.href = "/";
  };

  if (!open) return <button className="del-account-open" onClick={() => setOpen(true)}>アカウントを削除する</button>;
  return (
    <div className="del-account">
      <b>アカウントを削除しますか?</b>
      <ul>
        <li>ログイン情報、お知らせの設定、辞書づくりの参加情報が消えます。</li>
        {alone === true && <li><b>家庭のメンバーがあなただけなので、在庫・買い物リスト・レシピなど家庭のデータもすべて消えます。</b></li>}
        {alone === false && <li>家族が残っている家庭のデータは消えず、家族はそのまま使えます。</li>}
        {alone == null && <li>家庭のメンバーが自分だけなら、家庭のデータもすべて消えます。家族が残っていれば、家庭のデータは残ります。</li>}
        <li>元に戻すことはできません。</li>
      </ul>
      <label>確認のため「削除」と入力してください
        <input value={word} onChange={(e) => setWord(e.target.value)} placeholder="削除" /></label>
      {err && <div className="err">{err}</div>}
      <div className="del-account-btns">
        <button onClick={() => { setOpen(false); setWord(""); }}>やめる</button>
        <button className="danger" disabled={word.trim() !== "削除" || busy} onClick={run}>{busy ? "…" : "完全に削除する"}</button>
      </div>
    </div>
  );
}
