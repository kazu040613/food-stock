"use client";
// 管理者用ページ:動いているかの確認と、利用状況の数字だけ(見るだけ)
// 各家庭の中身は見えない。データベース側(admin_stats)で管理者以外は弾く
import { useCallback, useEffect, useState } from "react";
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

function Bars({ data }: { data: Day[] }) {
  const days: Day[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000 + 9 * 3600000).toISOString().slice(0, 10);
    days.push({ day: d, n: data.find((x) => x.day === d)?.n ?? 0 });
  }
  const max = Math.max(1, ...days.map((d) => d.n));
  return (
    <div className="adm-bars" aria-label="直近14日">
      {days.map((d) => (
        <div key={d.day} className="adm-bar" title={`${d.day.slice(5).replace("-", "/")}:${d.n}件`}>
          <i style={{ height: `${Math.max(d.n ? 8 : 2, (d.n / max) * 100)}%` }} />
        </div>
      ))}
    </div>
  );
}

function Num({ label, value, sub }: { label: string; value: number | null | undefined; sub?: string }) {
  return (
    <div className="adm-num">
      <small>{label}</small>
      <b>{fmt(value)}</b>
      {sub && <em>{sub}</em>}
    </div>
  );
}

function Status({ title, c }: { title: string; c: Check }) {
  return (
    <div className={`adm-status ${c.state}`}>
      <span className="adm-dot" />
      <div><b>{title}</b><small>{c.state === "wait" ? "確認中…" : c.text}</small></div>
    </div>
  );
}

export default function AdminApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [stats, setStats] = useState<Stats | null>(null);
  const [denied, setDenied] = useState(false);
  const [err, setErr] = useState("");
  const [api, setApi] = useState<Check>({ state: "wait", text: "" });
  const [site, setSite] = useState<Check>({ state: "wait", text: "" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const load = useCallback(async () => {
    setBusy(true); setErr("");
    const { data, error } = await supabase.rpc("admin_stats");
    if (error) {
      if (error.code === "42501" || /admin only/.test(error.message)) setDenied(true);
      else setErr("数字を読み込めませんでした");
      setBusy(false);
      return;
    }
    setDenied(false);
    setStats(data as Stats);
    setBusy(false);
    // 商品情報APIの接続(テスト用のバーコードで確認)
    setApi({ state: "wait", text: "" });
    supabase.functions.invoke("jan", { body: { selftest: true } })
      .then(({ data: d, error: e }) => setApi(e || !d?.ok ? { state: "ng", text: "つながりません" } : { state: "ok", text: "つながっています" }))
      .catch(() => setApi({ state: "ng", text: "つながりません" }));
    // アプリの画面
    setSite({ state: "wait", text: "" });
    fetch("/sw.js", { cache: "no-store" })
      .then((r) => setSite(r.ok ? { state: "ok", text: "開けます" } : { state: "ng", text: `エラー(${r.status})` }))
      .catch(() => setSite({ state: "ng", text: "開けません" }));
  }, []);

  useEffect(() => { if (session) load(); }, [session, load]);

  if (!isConfigured) return <div className="center"><div className="card auth"><h1>設定がまだです</h1></div></div>;
  if (session === undefined) return <Spinner />;
  if (!session) return <Auth hasInvite={false} title="かいおき 管理" lead="管理者だけが見られるページです" />;
  if (denied) return (
    <div className="center"><div className="card auth">
      <h1>管理者だけが見られます</h1>
      <p className="lead">このアカウントには管理者の権限がありません</p>
      <a className="adm-reload" style={{ display: "inline-block", marginTop: 12, textDecoration: "none" }} href="/">アプリに戻る</a>
    </div></div>
  );
  if (!stats) return err ? <div className="center"><div className="card auth"><h1>{err}</h1><button className="adm-reload" onClick={load}>もう一度</button></div></div> : <Spinner />;

  const s = stats;
  const cron = cronCheck(s.health);
  const ng = [cron, api, site].some((c) => c.state === "ng");
  const janTotal = s.jan_found + s.jan_not_found;

  return (
    <div className="adm">
      <header className="adm-head">
        <div>
          <b>かいおき 管理</b>
          <small>見るだけのページ・{new Date(s.now).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}時点</small>
        </div>
        <button className="adm-reload" onClick={load} disabled={busy}>{busy ? "読込中…" : "更新"}</button>
      </header>

      <section className={`adm-sum ${ng ? "ng" : "ok"}`}>
        {ng ? "⚠️ 確認が必要なところがあります" : "✅ すべて正常に動いています"}
      </section>

      <h2 className="adm-h">動いているか</h2>
      <div className="adm-list">
        <Status title="アプリの画面" c={site} />
        <Status title="商品情報API" c={api} />
        <Status title="毎時のお知らせ" c={cron} />
      </div>

      <h2 className="adm-h">使われ方</h2>
      <div className="adm-grid">
        <Num label="家庭" value={s.households} sub={`7日以内に動きあり ${fmt(s.households_active7)}`} />
        <Num label="利用者" value={s.users ?? s.members} sub={`家庭メンバー ${fmt(s.members)}`} />
        <Num label="食品" value={s.items_food} />
        <Num label="日用品" value={s.items_daily} />
        <Num label="お知らせ登録" value={s.push_subs} sub={`今日送った ${fmt(s.push_sent_today)}`} />
        <Num label="買い物リスト(未購入)" value={s.shopping_open} />
      </div>

      <div className="adm-card">
        <div className="adm-card-h"><b>登録された品物</b><small>直近14日・7日で{fmt(s.items_new7)}件</small></div>
        <Bars data={s.items_new14} />
      </div>
      <div className="adm-card">
        <div className="adm-card-h"><b>新しい利用者</b><small>直近14日</small></div>
        <Bars data={s.users_new14} />
      </div>

      <h2 className="adm-h">バーコード辞書</h2>
      <div className="adm-grid">
        <Num label="みんなの辞書に載った" value={s.dict_listed} sub={`登録されたバーコード ${fmt(s.dict_codes)}`} />
        <Num label="辞書づくりの協力者" value={s.contributors} />
        <Num label="家庭ごとの覚えた番号" value={s.barcodes} />
        <Num label="API問い合わせ(24時間)" value={s.jan_calls24} sub={janTotal ? `保存済み ${fmt(janTotal)}・見つかった ${Math.round((s.jan_found / janTotal) * 100)}%` : "保存済み 0"} />
      </div>

      <h2 className="adm-h">リンク</h2>
      <div className="adm-links">
        <a href="https://github.com/kazu040613/food-stock/blob/main/docs/%E4%BD%9C%E6%A5%AD%E3%83%AD%E3%82%B0.md" target="_blank" rel="noreferrer">作業ログ</a>
        <a href="https://github.com/kazu040613/food-stock/actions" target="_blank" rel="noreferrer">GitHub(テスト結果)</a>
        <a href="https://dash.cloudflare.com/" target="_blank" rel="noreferrer">Cloudflare</a>
        <a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer">Supabase</a>
        <a href="/">アプリを開く</a>
      </div>
      <p className="adm-note">各家庭の中身(名前・食品名など)はここには表示されません。数字のまとめだけです。</p>
    </div>
  );
}
