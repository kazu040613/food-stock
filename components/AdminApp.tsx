"use client";
// 管理者用ページ:動いているかの確認と、利用状況の数字だけ(見るだけ)
// 各家庭の中身は見えない。データベース側(admin_stats)で管理者以外は弾く
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, supabase } from "@/lib/supabase";
import Auth from "./Auth";
import Spinner from "./Spinner";

type Day = { day: string; n: number };
type Health = { cron_active: boolean | null; cron_last_run: string | null; cron_last_status: string | null; http_status: number | null; http_at: string | null; http_error: string | null } | null;
type Stats = {
  households: number; households_active7: number; members: number; users: number | null; users_new14: Day[];
  items_food: number; items_daily: number; items_new7: number; items_new14: Day[]; shopping_open: number;
  barcodes: number; dict_codes: number; dict_listed: number; dict_entries: number; contributors: number;
  push_subs: number; push_sent_today: number; jan_found: number; jan_not_found: number; jan_calls24: number;
  health: Health; now: string;
};
type Check = { state: "ok" | "ng" | "wait"; text: string };

const ago = (iso?: string | null) => {
  if (!iso) return "記録なし";
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "たった今";
  if (m < 60) return `${m}分前`;
  if (m < 60 * 24) return `${Math.round(m / 60)}時間前`;
  return `${Math.round(m / 1440)}日前`;
};
const fmt = (n: number | null | undefined) => (n == null ? "—" : n.toLocaleString("ja-JP"));

function cronCheck(h: Health): Check {
  if (!h) return { state: "ng", text: "状態を読めませんでした" };
  if (!h.cron_active) return { state: "ng", text: "毎時の仕組みが止まっています" };
  const fresh = h.cron_last_run && Date.now() - new Date(h.cron_last_run).getTime() < 75 * 60000;
  if (!fresh) return { state: "ng", text: `最後に動いたのが${ago(h.cron_last_run)}` };
  if (h.http_error || (h.http_status && h.http_status >= 400)) return { state: "ng", text: `送信でエラー(${h.http_status ?? h.http_error})` };
  return { state: "ok", text: `${ago(h.cron_last_run)}に動きました` };
}

function useCount(v: number | null | undefined) {
  const [n, setN] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (v == null) return;
    const a = from.current, t0 = performance.now(), dur = 900;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      setN(Math.round(a + (v - a) * e));
      if (k < 1) raf = requestAnimationFrame(step); else from.current = v;
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [v]);
  return v == null ? null : n;
}

function Bars({ data, color }: { data: Day[]; color?: string }) {
  const days: Day[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000 + 9 * 3600000).toISOString().slice(0, 10);
    days.push({ day: d, n: data.find((x) => x.day === d)?.n ?? 0 });
  }
  const max = Math.max(1, ...days.map((d) => d.n));
  const md = (d: string) => d.slice(5).replace("-", "/").replace(/^0/, "");
  return (
    <>
      <div className="adm-bars" style={{ ["--c" as string]: color }} aria-label="直近14日">
        {days.map((d, i) => (
          <div key={d.day} className={`adm-bar${d.n ? "" : " zero"}`} title={`${md(d.day)}:${d.n}件`}>
            <i style={{ height: `${d.n ? Math.max(8, (d.n / max) * 100) : 3}%`, animationDelay: `${i * 30}ms` }} />
          </div>
        ))}
      </div>
      <div className="adm-axis adm-mono"><span>{md(days[0].day)}</span><span>今日</span></div>
    </>
  );
}

function Num({ label, value, sub, color }: { label: string; value: number | null | undefined; sub?: string; color?: string }) {
  const n = useCount(value);
  return (
    <div className="adm-num" style={{ ["--c" as string]: color }}>
      <small>{label}</small>
      <b className="adm-mono">{fmt(n)}</b>
      {sub && <em>{sub}</em>}
    </div>
  );
}

const TAG = { ok: "ONLINE", ng: "ALERT", wait: "CHECKING" } as const;
function Status({ title, c }: { title: string; c: Check }) {
  return (
    <div className={`adm-status ${c.state}`}>
      <span className="adm-dot" />
      <span className="adm-tag adm-mono">{TAG[c.state]}</span>
      <b>{title}</b>
      <small>{c.state === "wait" ? "確認中…" : c.text}</small>
    </div>
  );
}

function Clock() {
  const [t, setT] = useState<Date | null>(null);
  useEffect(() => { setT(new Date()); const id = setInterval(() => setT(new Date()), 1000); return () => clearInterval(id); }, []);
  if (!t) return null;
  return (
    <div className="adm-clock adm-mono">
      {t.toLocaleTimeString("ja-JP", { hour12: false })}
      <small style={{ display: "block" }}>{t.toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", weekday: "short" })} JST</small>
    </div>
  );
}

type Log = { t: string; state: Check["state"]; text: string };
const hhmmss = () => new Date().toLocaleTimeString("ja-JP", { hour12: false });

export default function AdminApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [stats, setStats] = useState<Stats | null>(null);
  const [denied, setDenied] = useState(false);
  const [err, setErr] = useState("");
  const [api, setApi] = useState<Check>({ state: "wait", text: "" });
  const [site, setSite] = useState<Check>({ state: "wait", text: "" });
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<Log[]>([]);
  const log = useCallback((state: Check["state"], text: string) => setLogs((l) => [...l.slice(-40), { t: hhmmss(), state, text }]), []);

  useEffect(() => {
    if (!isConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const load = useCallback(async () => {
    setBusy(true); setErr("");
    log("wait", "データを読み込み中…");
    const { data, error } = await supabase.rpc("admin_stats");
    if (error) {
      if (error.code === "42501" || /admin only/.test(error.message)) setDenied(true);
      else { setErr("数字を読み込めませんでした"); log("ng", "数字の読み込みに失敗"); }
      setBusy(false);
      return;
    }
    setDenied(false);
    const st = data as Stats;
    setStats(st);
    setBusy(false);
    const c = cronCheck(st.health);
    log(c.state, `毎時のお知らせ:${c.text}`);
    log("ok", `家庭 ${st.households}・品物 ${st.items_food + st.items_daily}・辞書 ${st.dict_listed}`);
    setApi({ state: "wait", text: "" });
    supabase.functions.invoke("jan", { body: { selftest: true } })
      .then(({ data: d, error: e }) => { const ok = !e && d?.ok; setApi(ok ? { state: "ok", text: "つながっています" } : { state: "ng", text: "つながりません" }); log(ok ? "ok" : "ng", `商品情報API:${ok ? "応答あり" : "応答なし"}`); })
      .catch(() => { setApi({ state: "ng", text: "つながりません" }); log("ng", "商品情報API:応答なし"); });
    setSite({ state: "wait", text: "" });
    const t0 = performance.now();
    fetch("/sw.js", { cache: "no-store" })
      .then((r) => { const ms = Math.round(performance.now() - t0); setSite(r.ok ? { state: "ok", text: `開けます(${ms}ms)` } : { state: "ng", text: `エラー(${r.status})` }); log(r.ok ? "ok" : "ng", `アプリの画面:${r.ok ? `${ms}ms` : r.status}`); })
      .catch(() => { setSite({ state: "ng", text: "開けません" }); log("ng", "アプリの画面:開けません"); });
  }, [log]);

  useEffect(() => { if (session) load(); }, [session, load]);
  // 60秒ごとに自動で更新(画面を見ている間だけ)
  useEffect(() => {
    if (!session || denied) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") load(); }, 60000);
    return () => clearInterval(id);
  }, [session, denied, load]);
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [logs]);

  if (!isConfigured) return <div className="center"><div className="card auth"><h1>設定がまだです</h1></div></div>;
  if (session === undefined) return <Spinner />;
  if (!session) return <Auth hasInvite={false} title="かいおき 管理" lead="管理者だけが見られるページです" />;
  if (denied) return (
    <div className="adm-root"><div className="adm-gate"><div className="box">
      <b className="adm-mono">ACCESS DENIED</b>
      <h1>管理者だけが見られます</h1>
      <p>このアカウントには管理者の権限がありません</p>
      <a className="adm-reload" href="/">アプリに戻る</a>
    </div></div></div>
  );
  if (!stats) return err ? (
    <div className="adm-root"><div className="adm-gate"><div className="box">
      <b className="adm-mono">ERROR</b><h1>{err}</h1><p>時間をおいてもう一度試してください</p>
      <button className="adm-reload" onClick={load}>もう一度</button>
    </div></div></div>
  ) : <div className="adm-root"><Spinner /></div>;

  const s = stats;
  const cron = cronCheck(s.health);
  const checks = [site, api, cron];
  const ng = checks.filter((c) => c.state === "ng").length;
  const okN = checks.filter((c) => c.state === "ok").length;
  const janTotal = s.jan_found + s.jan_not_found;
  const hit = janTotal ? Math.round((s.jan_found / janTotal) * 100) : 0;

  return (
    <div className="adm-root">
      <div className="adm">
        <header className="adm-head">
          <div className="adm-logo">か</div>
          <div className="adm-title"><b>かいおき 管理</b><small className="adm-mono">CONTROL ROOM</small></div>
          <span className="adm-live adm-mono"><i />LIVE</span>
          <button className="adm-reload adm-mono" onClick={load} disabled={busy}>{busy ? "SYNC…" : "↻ 更新"}</button>
        </header>

        <section className={`adm-hero ${ng ? "ng" : "ok"}`}>
          <div className="adm-orb">{ng ? "!" : "✓"}</div>
          <div>
            <b>{ng ? `${ng}件 確認が必要です` : "すべて正常に動いています"}</b>
            <small className="adm-mono">SYSTEMS {okN}/{checks.length} ONLINE</small>
            <small>60秒ごとに自動で更新</small>
          </div>
          <Clock />
        </section>

        <h2 className="adm-h adm-mono">SYSTEM STATUS</h2>
        <div className="adm-sys">
          <Status title="アプリの画面" c={site} />
          <Status title="商品情報API" c={api} />
          <Status title="毎時のお知らせ" c={cron} />
        </div>

        <h2 className="adm-h adm-mono">USAGE</h2>
        <div className="adm-grid six">
          <Num label="家庭" value={s.households} sub={`7日以内に動きあり ${fmt(s.households_active7)}`} color="#2fd08a" />
          <Num label="利用者" value={s.users ?? s.members} sub={`家庭メンバー ${fmt(s.members)}`} color="#3fc6ff" />
          <Num label="食品" value={s.items_food} sub={`7日で＋${fmt(s.items_new7)}`} color="#ffb547" />
          <Num label="日用品" value={s.items_daily} color="#c58bff" />
          <Num label="お知らせ登録" value={s.push_subs} sub={`今日送った ${fmt(s.push_sent_today)}`} color="#ff7aa8" />
          <Num label="買い物リスト(未購入)" value={s.shopping_open} color="#7df0b8" />
        </div>
        <div className="adm-charts">
          <div className="adm-card">
            <div className="adm-card-h"><b>登録された品物</b><small className="adm-mono">14 DAYS</small></div>
            <Bars data={s.items_new14} color="#ffb547" />
          </div>
          <div className="adm-card">
            <div className="adm-card-h"><b>新しい利用者</b><small className="adm-mono">14 DAYS</small></div>
            <Bars data={s.users_new14} color="#3fc6ff" />
          </div>
        </div>

        <h2 className="adm-h adm-mono">BARCODE DICTIONARY</h2>
        <div className="adm-grid">
          <Num label="みんなの辞書に載った" value={s.dict_listed} sub={`登録されたバーコード ${fmt(s.dict_codes)}`} color="#2fd08a" />
          <Num label="辞書づくりの協力者" value={s.contributors} color="#3fc6ff" />
          <Num label="家庭ごとの覚えた番号" value={s.barcodes} color="#c58bff" />
          <Num label="API問い合わせ(24時間)" value={s.jan_calls24} sub={`保存済み ${fmt(janTotal)}`} color="#ffb547" />
        </div>
        <div className="adm-card" style={{ marginTop: 10 }}>
          <div className="adm-card-h"><b>商品データベースで見つかった割合</b><small className="adm-mono">{hit}%</small></div>
          <div className="adm-meter"><i style={{ width: `${hit}%` }} /></div>
        </div>

        <h2 className="adm-h adm-mono">ACTIVITY LOG</h2>
        <div className="adm-log adm-mono" ref={logRef}>
          {logs.map((l, i) => (
            <div key={i}><span className="t">{l.t}</span><span className={l.state}>{l.state === "ok" ? "[OK]" : l.state === "ng" ? "[NG]" : "[..]"}</span> {l.text}</div>
          ))}
          <div><span className="t">{hhmmss()}</span><span className="cur" /></div>
        </div>

        <h2 className="adm-h adm-mono">LINKS</h2>
        <div className="adm-links">
          <a href="https://github.com/kazu040613/food-stock/blob/main/docs/%E4%BD%9C%E6%A5%AD%E3%83%AD%E3%82%B0.md" target="_blank" rel="noreferrer">作業ログ</a>
          <a href="https://github.com/kazu040613/food-stock/actions" target="_blank" rel="noreferrer">GitHub(テスト結果)</a>
          <a href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">Cloudflare</a>
          <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Supabase</a>
          <a href="/">アプリを開く →</a>
        </div>
        <p className="adm-note">各家庭の中身(名前・食品名など)はここには表示されません。数字のまとめだけです。</p>
      </div>
    </div>
  );
}
