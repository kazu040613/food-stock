"use client";
// 管理者用ページ:協力者からの「直してほしい」の知らせ(一覧 → 1件ずつ開いて対応)
// ・持ち主以外には「ページが見つかりません」と同じ画面
// ・直す/このままにするは、2段階認証でログインしているときだけ(データベース側でも確かめる)
import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, supabase } from "@/lib/supabase";
import { mfaState } from "@/lib/mfa";
import FakeNotFound from "./FakeNotFound";

type Report = { id: number; code: string; shown_name: string | null; current_name: string | null; suggest: string; note: string | null;
  reporter_name: string; status: "open" | "done" | "dismissed"; created_at: string; resolved_at: string | null };

const when = (iso: string) => new Date(iso).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const STATUS: Record<Report["status"], string> = { open: "未対応", done: "直した", dismissed: "このままにした" };
const idFromUrl = () => {
  if (typeof window === "undefined") return null;
  const v = Number(new URLSearchParams(window.location.search).get("id"));
  return Number.isFinite(v) && v > 0 ? v : null;
};

export default function AdminReports() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [owner, setOwner] = useState<boolean | null>(null);
  const [aal2, setAal2] = useState(false);
  const [tab, setTab] = useState<"open" | "closed">("open");
  const [rows, setRows] = useState<Report[] | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    if (!isConfigured) { setSession(null); return; }
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!session) return;
    supabase.rpc("am_i_app_owner").then(({ data }) => setOwner(data === true));
    mfaState().then((m) => setAal2(m.current === "aal2"));
  }, [session]);

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("admin_reports", { p_status: "all" });
    if (error) { setMsg("読み込めませんでした"); return; }
    setRows((data ?? []) as Report[]);
  }, []);
  useEffect(() => { if (owner) load(); }, [owner, load]);

  // 1件を開く/閉じる(ブラウザの「戻る」でも一覧に戻れるように URL に残す)
  useEffect(() => {
    setOpenId(idFromUrl());
    const onPop = () => { setOpenId(idFromUrl()); setConfirm(null); setMsg(""); };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const open = (r: Report) => {
    window.history.pushState(null, "", `/admin/reports?id=${r.id}`);
    setOpenId(r.id); setName(r.suggest); setConfirm(null); setMsg("");
    window.scrollTo(0, 0);
  };
  const back = () => {
    if (idFromUrl()) window.history.back();
    else setOpenId(null);
  };

  const cur = rows?.find((r) => r.id === openId) ?? null;
  useEffect(() => { if (cur) setName(cur.suggest); }, [cur?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const resolve = async (apply: boolean) => {
    if (!cur) return;
    const key = apply ? "apply" : "keep";
    if (confirm !== key) { setConfirm(key); setTimeout(() => setConfirm((x) => (x === key ? null : x)), 4000); return; }
    setConfirm(null); setBusy(true); setMsg("");
    const { error } = await supabase.rpc("admin_report_resolve", { p_id: cur.id, p_apply: apply, p_name: apply ? name : null });
    setBusy(false);
    if (error) {
      setMsg(/mfa required/.test(error.message) ? "2段階認証でログインし直してください"
        : /bad name/.test(error.message) ? "名前は1〜60文字で入れてください"
        : /already/.test(error.message) ? "この知らせは、もう対応済みです" : "できませんでした:" + error.message);
      return;
    }
    await load();
    setMsg(apply ? "✅ 辞書の名前を直しました" : "このままにしました");
  };

  if (session === undefined || (session && owner === null)) return null;
  if (!session || !owner) return <FakeNotFound />;

  const openRows = (rows ?? []).filter((r) => r.status === "open");
  const closedRows = (rows ?? []).filter((r) => r.status !== "open");
  const list = tab === "open" ? openRows : closedRows;

  return (
    <div className="adm-root">
      <div className="adm">
        <header className="adm-head">
          <button className="adm-reload adm-mono" onClick={cur ? back : () => { window.location.href = "/admin"; }}>← {cur ? "一覧へ" : "管理画面へ"}</button>
          <div className="adm-title"><b>直してほしい</b><small className="adm-mono">REPORTS</small></div>
          <span className={"adm-mfa adm-mono" + (aal2 ? " on" : "")}>{aal2 ? "🔐 MFA" : "🔓 VIEW"}</span>
        </header>

        {!aal2 && <div className="adm-lock">🔓 見るだけです。直すには、2段階認証でログインしてください</div>}

        {!cur && (
          <>
            <div className="adm-seg rp-tabs">
              <button className={tab === "open" ? "on" : ""} onClick={() => setTab("open")}>未対応 {openRows.length}</button>
              <button className={tab === "closed" ? "on" : ""} onClick={() => setTab("closed")}>対応済み {closedRows.length}</button>
            </div>
            {rows === null && <div className="adm-empty">読み込み中…</div>}
            {rows !== null && list.length === 0 && (
              <div className="adm-card rp-empty">{tab === "open" ? "📭 未対応の知らせはありません" : "まだありません"}</div>
            )}
            {list.map((r) => (
              <button key={r.id} className={"rp-row " + r.status} onClick={() => open(r)}>
                <div className="rp-main">
                  <b>{r.current_name ?? r.shown_name ?? r.code}</b>
                  <span className="rp-arrow">→ {r.suggest}</span>
                  <small className="adm-mono">{when(r.created_at)}・{r.reporter_name || "協力者"}{r.status !== "open" ? `・${STATUS[r.status]}` : ""}</small>
                </div>
                <span className="rp-chev">›</span>
              </button>
            ))}
          </>
        )}

        {openId !== null && !cur && rows !== null && <div className="adm-card rp-empty">この知らせは見つかりませんでした</div>}

        {cur && (
          <div className="adm-card rp-detail">
            <div className={"rp-status " + cur.status}>{STATUS[cur.status]}</div>
            <dl>
              <dt>バーコード</dt><dd className="adm-mono">{cur.code}</dd>
              <dt>いまの辞書の名前</dt><dd>{cur.current_name ?? "(辞書に載っていません)"}</dd>
              {cur.shown_name && cur.shown_name !== cur.current_name && (<><dt>知らせたときの名前</dt><dd>{cur.shown_name}</dd></>)}
              <dt>知らせてくれた名前</dt><dd className="rp-suggest">{cur.suggest}</dd>
              {cur.note && (<><dt>ひとこと</dt><dd>{cur.note}</dd></>)}
              <dt>送った人</dt><dd>{cur.reporter_name || "協力者"}・{when(cur.created_at)}</dd>
              {cur.resolved_at && (<><dt>対応した日</dt><dd>{when(cur.resolved_at)}</dd></>)}
            </dl>

            {cur.status === "open" && (
              <div className="adm-edit">
                <label>直す名前(必要なら書きかえてから)
                  <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} disabled={!aal2 || busy} />
                </label>
                <div className="adm-acts">
                  <button className="adm-btn primary" disabled={!aal2 || busy} onClick={() => resolve(true)}>
                    {confirm === "apply" ? "もう一度押して直す" : "この名前に直す"}
                  </button>
                  <button className="adm-btn" disabled={!aal2 || busy} onClick={() => resolve(false)}>
                    {confirm === "keep" ? "もう一度押す" : "このままにする"}
                  </button>
                </div>
                <p className="adm-note2">直すと、みんなの辞書の名前がすぐ変わります。あとから管理画面の「直した履歴」で戻せます。</p>
              </div>
            )}
            {msg && <div className={"adm-msg" + (msg.startsWith("✅") || msg === "このままにしました" ? " ok" : "")}>{msg}</div>}
            {cur.status !== "open" && <button className="adm-btn" style={{ marginTop: 12 }} onClick={back}>← 一覧へ戻る</button>}
          </div>
        )}
      </div>
    </div>
  );
}
