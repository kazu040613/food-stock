"use client";
// 管理者用ページ:動いているかの確認と、利用状況の数字だけ(見るだけ)
// 各家庭の中身は見えない。データベース側(admin_stats)で持ち主以外は弾く
// 持ち主以外(ログインしていない人も)には、ふつうの「ページが見つかりません」を見せる
import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@/lib/backend";
import { isConfigured, api } from "@/lib/backend";
import FakeNotFound from "./FakeNotFound";
import AdminDict from "./AdminDict";
import { mfaState } from "@/lib/mfa";

type Day = { day: string; n: number };
type Health = { cron_active: boolean | null; cron_last_run: string | null; cron_last_status: string | null; http_status: number | null; http_at: string | null; http_error: string | null } | null;
type Stats = {
  households: number; households_active7: number; members: number; users: number | null; users_new14: Day[];
  items_food: number; items_daily: number; items_new7_food: number; items_new7_daily: number; items_new14: Day[]; shopping_open: number;
  barcodes: number; dict_codes: number; dict_listed: number; dict_entries: number; contributors: number;
  push_subs: number; push_sent_today: number; jan_found: number; jan_not_found: number; jan_calls24: number; reports_open?: number;
  scans30?: Partial<Record<"dict" | "api" | "none", number>>; dict_same_api?: number;
  households_using: number; push_households: number; features30: Partial<Record<"shopping" | "cook" | "daily" | "freeze", number>>;
  health: Health; now: string;
};
type Check = { state: "ok" | "ng" | "wait" | "off"; text: string };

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
  const md = (d: string) => { const [, m, dd] = d.split("-"); return `${+m}/${+dd}`; };
  return (
    <>
      <div className="adm-bars" style={{ ["--c" as string]: color }} aria-label="直近14日">
        {days.map((d, i) => (
          <div key={d.day} className={`adm-bar${d.n ? "" : " zero"}`} title={`${md(d.day)}:${d.n}件`}>
            {d.n > 0 && <span className="adm-mono">{d.n}</span>}
            <i style={{ height: `${d.n ? Math.max(8, (d.n / max) * 78) : 3}%`, animationDelay: `${i * 30}ms` }} />
          </div>
        ))}
      </div>
      <div className="adm-axis adm-mono">
        {days.map((d, i) => (
          <span key={d.day}>{i === 13 ? "今日" : (13 - i) % 2 === 0 ? md(d.day) : ""}</span>
        ))}
      </div>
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

function Feat({ label, n, total, color }: { label: string; n: number; total: number; color: string }) {
  const pct = total ? Math.round((n / total) * 100) : 0;
  return (
    <div className="adm-feat" style={{ ["--c" as string]: color }}>
      <span>{label}</span>
      <div className="adm-meter"><i style={{ width: `${pct}%` }} /></div>
      <b className="adm-mono">{n}<small>家庭・{pct}%</small></b>
    </div>
  );
}

const TAG = { ok: "ONLINE", ng: "ALERT", wait: "CHECKING", off: "OFF" } as const;
function Status({ title, c, extra }: { title: string; c: Check; extra?: string }) {
  return (
    <div className={`adm-status ${c.state}`}>
      <span className="adm-dot" />
      <span className="adm-tag adm-mono">{TAG[c.state]}</span>
      <b>{title}</b>
      <small>{c.state === "wait" ? "確認中…" : c.text}</small>
      {extra && <small className="adm-extra">{extra}</small>}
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
  const [janApi, setApi] = useState<Check>({ state: "wait", text: "" });
  const [site, setSite] = useState<Check>({ state: "wait", text: "" });
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<Log[]>([]);
  const [aal2, setAal2] = useState(false);
  const [tick, setTick] = useState(0);
  const log = useCallback((state: Check["state"], text: string) => setLogs((l) => [...l.slice(-40), { t: hhmmss(), state, text }]), []);

  useEffect(() => {
    if (!isConfigured) return;
    api.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = api.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // 商品情報APIの確認は、開いたとき・「更新」ボタン・30分ごとだけ(サーバー側でも30分覚えている)
  const apiAt = useRef(0);
  const [apiChecked, setApiChecked] = useState<string | null>(null);
  const checkApi = useCallback((force: boolean) => {
    apiAt.current = Date.now();
    setApi((a) => (a.state !== "wait" ? a : { state: "wait", text: "" }));
    api.functions.invoke("jan", { body: { selftest: true, force } })
      .then(({ data: d, error: e }) => {
        if (!e && d?.off) { setApi({ state: "off", text: "使わない設定です(みんなの辞書だけ)" }); setApiChecked(null); return; }
        const ok = !e && d?.ok;
        setApi(ok ? { state: "ok", text: "つながっています" } : { state: "ng", text: "つながりません" });
        setApiChecked(d?.checked_at ?? new Date().toISOString());
        log(ok ? "ok" : "ng", `商品情報API:${ok ? "応答あり" : "応答なし"}${d?.cached ? `(${ago(d.checked_at)}の結果)` : ""}`);
      })
      .catch(() => { setApi({ state: "ng", text: "つながりません" }); log("ng", "商品情報API:応答なし"); });
  }, [log]);

  const load = useCallback(async (opts?: { manual?: boolean }) => {
    setBusy(true); setErr("");
    log("wait", "データを読み込み中…");
    const { data, error } = await api.rpc("admin_stats");
    if (error) {
      if (error.code === "42501" || /admin only/.test(error.message)) setDenied(true);
      else { setErr("数字を読み込めませんでした"); log("ng", "数字の読み込みに失敗(もう一度「更新」)"); }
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
    if (opts?.manual) checkApi(true);
    else if (Date.now() - apiAt.current >= 30 * 60000) checkApi(false);
    setSite({ state: "wait", text: "" });
    const t0 = performance.now();
    fetch("/sw.js", { cache: "no-store" })
      .then((r) => { const ms = Math.round(performance.now() - t0); setSite(r.ok ? { state: "ok", text: `開けます(${ms}ms)` } : { state: "ng", text: `エラー(${r.status})` }); log(r.ok ? "ok" : "ng", `アプリの画面:${r.ok ? `${ms}ms` : r.status}`); })
      .catch(() => { setSite({ state: "ng", text: "開けません" }); log("ng", "アプリの画面:開けません"); });
  }, [log, checkApi]);

  useEffect(() => { if (session) mfaState().then((m) => setAal2(m.current === "aal2")); }, [session]);
  useEffect(() => { if (session) load(); }, [session, load]);
  // 60秒ごとに自動で更新(画面を見ている間だけ)
  useEffect(() => {
    if (!session || denied) return;
    const id = setInterval(() => { if (document.visibilityState === "visible") load(); }, 60000);
    return () => clearInterval(id);
  }, [session, denied, load]);
  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => { logRef.current?.scrollTo({ top: logRef.current.scrollHeight }); }, [logs]);

  useEffect(() => { if (stats) document.title = "かいおき 管理"; }, [stats]);

  // 持ち主と確認できるまでは何も見せない。持ち主でなければ 404 と同じ画面
  if (!isConfigured || session === null || denied || (err && !stats)) return <FakeNotFound />;
  if (session === undefined || !stats) return null;

  const s = stats;
  const cron = cronCheck(s.health);
  const checks = [site, janApi, cron].filter((c) => c.state !== "off");
  const ng = checks.filter((c) => c.state === "ng").length;
  const okN = checks.filter((c) => c.state === "ok").length;
  const janTotal = s.jan_found + s.jan_not_found;
  const hit = janTotal ? Math.round((s.jan_found / janTotal) * 100) : 0;

  const sc = { dict: s.scans30?.dict ?? 0, api: s.scans30?.api ?? 0, none: s.scans30?.none ?? 0 };
  const scTotal = sc.dict + sc.api + sc.none;
  const pct = (x: number) => (scTotal ? Math.round((x / scTotal) * 100) : 0);

  return (
    <div className="adm-root">
      <div className="adm">
        <header className="adm-head">
          <div className="adm-logo">か</div>
          <div className="adm-title"><b>かいおき 管理</b><small className="adm-mono">CONTROL ROOM</small></div>
          <span className={"adm-mfa adm-mono" + (aal2 ? " on" : "")} title={aal2 ? "2段階認証でログイン中" : "パスワードだけのログイン(見るだけ)"}>{aal2 ? "🔐 MFA" : "🔓 VIEW"}</span>
          <span className="adm-live adm-mono"><i />LIVE</span>
          <button className="adm-reload adm-mono" onClick={() => { load({ manual: true }); setTick((t) => t + 1); }} disabled={busy}>{busy ? "SYNC…" : "↻ 更新"}</button>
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

        <a className={"adm-inbox" + ((s.reports_open ?? 0) > 0 ? " has" : "")} href="/admin/reports">
          <span className="adm-inbox-ic">📮</span>
          <span className="adm-inbox-t"><b>直してほしい</b><small>協力者からの辞書の知らせ</small></span>
          <span className="adm-inbox-n adm-mono">{s.reports_open ?? 0}<small>件</small></span>
          <span className="rp-chev">›</span>
        </a>

        <h2 className="adm-h adm-mono">SYSTEM STATUS</h2>
        <div className="adm-sys">
          <Status title="アプリの画面" c={site} />
          <Status title="商品情報API" c={janApi} extra={apiChecked ? `${ago(apiChecked)}に確認・30分ごと` : undefined} />
          <Status title="毎時のお知らせ" c={cron} extra={`${fmt(s.push_subs)}台に登録・今日 ${fmt(s.push_sent_today)}件 送信`} />
        </div>

        <h2 className="adm-h adm-mono">USAGE</h2>
        <div className="adm-grid">
          <Num label="家庭" value={s.households} sub={`7日以内に動きあり ${fmt(s.households_active7)}`} color="#2fd08a" />
          <Num label="利用者" value={s.users ?? s.members} sub={`家庭メンバー ${fmt(s.members)}`} color="#3fc6ff" />
          <Num label="食品" value={s.items_food} sub={`7日で＋${fmt(s.items_new7_food)}`} color="#ffb547" />
          <Num label="日用品" value={s.items_daily} sub={`7日で＋${fmt(s.items_new7_daily)}`} color="#c58bff" />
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

        <h2 className="adm-h adm-mono">FEATURES</h2>
        <div className="adm-card">
          <div className="adm-card-h"><b>機能ごとの利用家庭</b><small className="adm-mono">30 DAYS / {fmt(s.households_using)}家庭中</small></div>
          <div className="adm-feats">
            {([
              ["買い物リスト", s.features30.shopping, "#7df0b8"],
              ["日用品の登録", s.features30.daily, "#c58bff"],
              ["冷凍", s.features30.freeze, "#3fc6ff"],
              ["「作った!」", s.features30.cook, "#ffb547"],
              ["お知らせ(今オン)", s.push_households, "#ff7aa8"],
            ] as [string, number | undefined, string][]).map(([label, n, c]) => (
              <Feat key={label} label={label} n={n ?? 0} total={s.households_using} color={c} />
            ))}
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

        <div className="adm-card" style={{ marginTop: 10 }}>
          <div className="adm-card-h"><b>読み取って名前が出た割合</b><small className="adm-mono">30 DAYS / {fmt(scTotal)}回</small></div>
          <div className="adm-feats">
            {([["辞書だけで出た", sc.dict, "#2fd08a"], ["商品情報APIで出た", sc.api, "#ffb547"], ["出なかった", sc.none, "#ff7aa8"]] as [string, number, string][]).map(([label, n, c]) => (
              <div key={label} className="adm-feat" style={{ ["--c" as string]: c }}>
                <span>{label}</span><div className="adm-meter"><i style={{ width: `${pct(n)}%` }} /></div>
                <b className="adm-mono">{n}<small>回・{pct(n)}%</small></b>
              </div>
            ))}
          </div>
          <p className="adm-note">家庭のアプリの読み取りだけ(辞書づくりと、その家で登録済みの物は数えません)。「辞書だけで出た」が50%以上なら、APIをやめる目安。<br />協力者の登録のうち、APIの名前と同じ物:{fmt(s.dict_same_api)}件</p>
        </div>

        <h2 className="adm-h adm-mono">DICTIONARY</h2>
        <AdminDict canEdit={aal2} log={log} tick={tick} total={s.dict_listed} />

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
          <a href="/">アプリを開く →</a>
        </div>
        <p className="adm-note">各家庭の中身(名前・食品名など)はここには表示されません。数字のまとめだけです。</p>
      </div>
    </div>
  );
}
