"use client";
// 管理者用ページ:辞書の管理(探す・直す・隠す・戻す・履歴・協力者)
// ・見るのは持ち主ならOK。直す操作は2段階認証でログインしているときだけ(データベース側でも確かめる)
// ・家庭のアプリだけで登録された物(その家庭の買い物が分かる物)は、データベースが返さない
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import { DAILY_CATS } from "@/lib/daily";

type Row = { code: string; name: string | null; kind: string | null; cat: string | null; store: string | null; unit: string | null;
  reason: "agreed" | "dict" | "edited" | "hidden"; contributor: string | null; updated_at: string | null };
type LogRow = { id: number; at: string; code: string; action: string; before: Record<string, unknown> | null; after: Record<string, unknown> | null };
type Contributor = { user_id: string; name: string; invited_by_name: string; active: boolean; is_admin: boolean; dict_count: number; created_at: string };

const FOOD_CATS = [
  ["veg", "野菜・果物"], ["meat", "肉・魚"], ["dairy", "乳製品・卵"], ["season", "調味料"], ["staple", "主食・麺"],
  ["frozen", "冷凍食品"], ["processed", "加工品・缶詰"], ["snack", "お菓子"], ["drink", "飲み物"], ["other", "その他"],
] as const;
const CAT_NAME: Record<string, string> = Object.fromEntries([...FOOD_CATS, ...DAILY_CATS.map((c) => [c.id, c.name])]);
const STORES = [["fridge", "冷蔵"], ["vege", "野菜室"], ["freezer", "冷凍"], ["room", "常温"]] as const;
const REASON: Record<Row["reason"], string> = { dict: "協力者の登録", agreed: "2家庭が一致", edited: "直した", hidden: "隠し中" };
const ACTION: Record<string, string> = { edit: "直した", hide: "隠した", unhide: "隠すのをやめた", clear: "協力者の登録に戻した", undo: "1つ前に戻した" };

const day = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) : "");
const when = (iso: string) => new Date(iso).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const nameOf = (r: Record<string, unknown> | null) => (r ? ((r.hidden ? "🙈 " : "") + ((r.name as string) || "(名前はそのまま)")) : "(直していない状態)");

type Props = { canEdit: boolean; log: (state: "ok" | "ng" | "wait", text: string) => void;
  /** 「更新」ボタンを押すたびに増える数(押されたら読み直す) */ tick: number;
  /** 辞書に載っている全体の件数(隠した物を除く) */ total: number };

export default function AdminDict({ canEdit, log, tick, total }: Props) {
  const [q, setQ] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", kind: "food", cat: "other", store: "room", unit: "個" });
  const [hist, setHist] = useState<LogRow[]>([]);
  const [people, setPeople] = useState<Contributor[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadList = useCallback(async (text: string) => {
    const { data, error } = await supabase.rpc("admin_dict_list", { p_q: text, p_limit: 50 });
    if (error) { setMsg("辞書を読み込めませんでした"); return; }
    setRows((data ?? []) as Row[]);
  }, []);
  const loadSide = useCallback(async () => {
    const [h, c] = await Promise.all([
      supabase.rpc("admin_dict_log", { p_limit: 20 }),
      supabase.rpc("admin_contributors"),
    ]);
    if (!h.error) setHist((h.data ?? []) as LogRow[]);
    if (!c.error) setPeople((c.data ?? []) as Contributor[]);
  }, []);

  const qRef = useRef(""); qRef.current = q;
  useEffect(() => { loadList(""); loadSide(); }, [loadList, loadSide]);
  // 「更新」ボタンで読み直す(最初の1回は上で読んでいる)
  useEffect(() => { if (tick > 0) { loadList(qRef.current.trim()); loadSide(); } }, [tick, loadList, loadSide]);
  // 自動では30分ごと(データベースへの問い合わせを増やしすぎない。商品情報APIには届かない)
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") { loadList(qRef.current.trim()); loadSide(); }
    }, 30 * 60000);
    return () => clearInterval(id);
  }, [loadList, loadSide]);
  const onSearch = (v: string) => {
    setQ(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => loadList(v.trim()), 350);
  };

  const pick = (r: Row) => {
    if (open === r.code) { setOpen(null); return; }
    setOpen(r.code); setConfirm(null); setMsg("");
    setForm({ name: r.name ?? "", kind: r.kind === "daily" ? "daily" : "food", cat: r.cat ?? (r.kind === "daily" ? "d_other" : "other"),
      store: r.store ?? "room", unit: r.unit ?? "個" });
  };

  // 2回押して実行(うっかり防止)
  const twice = (key: string) => {
    if (confirm === key) { setConfirm(null); return true; }
    setConfirm(key); setTimeout(() => setConfirm((x) => (x === key ? null : x)), 4000);
    return false;
  };

  const run = async (label: string, fn: () => PromiseLike<{ error: { message: string } | null }>) => {
    if (!canEdit) { setMsg("直すには、2段階認証でログインしてください"); return; }
    setBusy(true); setMsg("");
    const { error } = await fn();
    setBusy(false);
    if (error) {
      const m = /mfa required/.test(error.message) ? "2段階認証でログインし直してください" : /bad name/.test(error.message) ? "名前は1〜60文字で入れてください" : "できませんでした:" + error.message;
      setMsg(m); log("ng", `辞書:${label}に失敗`); return;
    }
    log("ok", `辞書:${label}`);
    await Promise.all([loadList(q.trim()), loadSide()]);
  };

  const r = rows?.find((x) => x.code === open);
  const cats = form.kind === "daily" ? DAILY_CATS.map((c) => [c.id, c.name] as const) : FOOD_CATS;

  return (
    <div className="adm-dict">
      {!canEdit && <div className="adm-lock">🔓 見るだけです。直すには、アプリの設定で2段階認証をオンにして、コードを入れてログインしてください</div>}

      <div className="adm-search">
        <span>🔍</span>
        <input value={q} onChange={(e) => onSearch(e.target.value)} placeholder="バーコードの番号か、商品名で探す" inputMode="search" />
        {q && <button onClick={() => onSearch("")} aria-label="消す">×</button>}
      </div>

      <div className="adm-card adm-dlist">
        <div className="adm-card-h"><b>辞書に載っている物 <span className="adm-total adm-mono">{total.toLocaleString("ja-JP")}件</span></b>
          <small className="adm-mono">{rows ? (q ? `${rows.length}${rows.length >= 50 ? "+" : ""}件見つかった` : `新しい${Math.min(rows.length, 50)}件・30分ごとに更新`) : "読込中…"}</small></div>
        {rows?.length === 0 && <div className="adm-empty">見つかりませんでした</div>}
        {rows?.map((x) => (
          <div key={x.code} className={"adm-drow" + (open === x.code ? " open" : "") + (x.reason === "hidden" ? " hid" : "")}>
            <button className="adm-drow-h" onClick={() => pick(x)}>
              <div className="adm-drow-main">
                <b>{x.name ?? "(名前なし)"}</b>
                <small className="adm-mono">{x.code}・{CAT_NAME[x.cat ?? ""] ?? x.cat ?? "—"}・{day(x.updated_at)}</small>
              </div>
              <span className={"adm-tag2 " + x.reason}>{REASON[x.reason]}{x.reason === "dict" && x.contributor ? `:${x.contributor}` : ""}</span>
            </button>

            {open === x.code && r && (
              <div className="adm-edit">
                <label>名前<input value={form.name} maxLength={60} onChange={(e) => setForm({ ...form, name: e.target.value })} disabled={!canEdit} /></label>
                <div className="adm-seg">
                  {[["food", "食品"], ["daily", "日用品"]].map(([k, n]) => (
                    <button key={k} className={form.kind === k ? "on" : ""} disabled={!canEdit}
                      onClick={() => setForm({ ...form, kind: k, cat: k === "daily" ? "d_other" : "other" })}>{n}</button>
                  ))}
                </div>
                <div className="adm-row2">
                  <label>種類
                    <select value={form.cat} onChange={(e) => setForm({ ...form, cat: e.target.value })} disabled={!canEdit}>
                      {cats.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                    </select>
                  </label>
                  <label>置き場所
                    <select value={form.store} onChange={(e) => setForm({ ...form, store: e.target.value })} disabled={!canEdit}>
                      {STORES.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
                    </select>
                  </label>
                  <label>単位<input value={form.unit} maxLength={8} onChange={(e) => setForm({ ...form, unit: e.target.value })} disabled={!canEdit} /></label>
                </div>
                <div className="adm-acts">
                  <button className="adm-btn primary" disabled={busy || !canEdit}
                    onClick={() => twice("save") && run(`「${form.name}」に直した`, () => supabase.rpc("admin_dict_set", {
                      p_code: x.code, p_name: form.name, p_kind: form.kind, p_cat: form.cat, p_store: form.store, p_unit: form.unit }))}>
                    {confirm === "save" ? "もう一度押して保存" : "直して保存"}
                  </button>
                  <button className="adm-btn" disabled={busy || !canEdit}
                    onClick={() => twice("hide") && run(x.reason === "hidden" ? `${x.code} の隠すをやめた` : `${x.code} を隠した`,
                      () => supabase.rpc("admin_dict_hide", { p_code: x.code, p_hidden: x.reason !== "hidden" }))}>
                    {confirm === "hide" ? "もう一度押す" : x.reason === "hidden" ? "隠すのをやめる" : "🙈 隠す"}
                  </button>
                  {(x.reason === "edited" || x.reason === "hidden") && (
                    <button className="adm-btn" disabled={busy || !canEdit}
                      onClick={() => twice("clear") && run(`${x.code} を協力者の登録に戻した`, () => supabase.rpc("admin_dict_clear", { p_code: x.code }))}>
                      {confirm === "clear" ? "もう一度押す" : "協力者の登録に戻す"}
                    </button>
                  )}
                </div>
                <p className="adm-note2">直した内容は、みんなの辞書でいちばん優先されます。自分で登録した家庭には、その家庭の名前が出ます。</p>
              </div>
            )}
          </div>
        ))}
        {msg && <div className="adm-msg">{msg}</div>}
      </div>

      <div className="adm-card">
        <div className="adm-card-h"><b>直した履歴</b><small className="adm-mono">新しい順</small></div>
        {hist.length === 0 && <div className="adm-empty">まだありません</div>}
        {hist.map((h) => (
          <div key={h.id} className="adm-hist">
            <div>
              <small className="adm-mono">{when(h.at)}・{h.code}</small>
              <b>{ACTION[h.action] ?? h.action}</b>
              <span className="adm-diff">{nameOf(h.before)} → {nameOf(h.after)}</span>
            </div>
            <button className="adm-btn sm" disabled={busy || !canEdit}
              onClick={() => twice(`undo${h.id}`) && run(`${h.code} を1つ前に戻した`, () => supabase.rpc("admin_dict_undo", { p_id: h.id }))}>
              {confirm === `undo${h.id}` ? "もう一度" : "この前に戻す"}
            </button>
          </div>
        ))}
      </div>

      <div className="adm-card">
        <div className="adm-card-h"><b>辞書づくりの協力者</b><small className="adm-mono">{people.length}人</small></div>
        {people.map((c) => (
          <div key={c.user_id} className={"adm-person" + (c.active ? "" : " off")}>
            <div>
              <b>{c.name || "(名前なし)"}{c.is_admin && <em>管理者</em>}{!c.active && <em className="off">停止中</em>}</b>
              <small>{c.invited_by_name ? `${c.invited_by_name}さんの招待・` : ""}辞書づくり {c.dict_count}件・{day(c.created_at)}から</small>
            </div>
            {!c.is_admin && (
              <button className="adm-btn sm" disabled={busy || !canEdit}
                onClick={() => twice(`p${c.user_id}`) && run(`${c.name}さんを${c.active ? "停止" : "再開"}`,
                  () => supabase.rpc("admin_contributor_set", { p_user: c.user_id, p_active: !c.active }))}>
                {confirm === `p${c.user_id}` ? "もう一度" : c.active ? "止める" : "再開する"}
              </button>
            )}
          </div>
        ))}
        <p className="adm-note2">止めると、その人の家庭の登録はみんなの辞書から外れます(消えはしないので、再開すれば戻ります)。</p>
      </div>
    </div>
  );
}
