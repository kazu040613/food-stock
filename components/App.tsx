"use client";
import Spinner from "./Spinner";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, supabase } from "@/lib/supabase";
import Auth from "./Auth";
import Setup from "./Setup";
import Main from "./Main";
import { registerSW } from "@/lib/push";
import { isOnline, recallHid, rememberHid } from "@/lib/offline";

/** 端末に保存されているログイン情報(オフラインで開くとき用) */
function storedSession(): Session | null {
  try {
    const k = Object.keys(localStorage).find((x) => x.startsWith("sb-") && x.endsWith("-auth-token"));
    const v = k ? JSON.parse(localStorage.getItem(k) || "null") : null;
    return v?.user?.id ? (v as Session) : null;
  } catch { return null; }
}

const INVITE_KEY = "food-stock-pending-invite";

/** ログイン状態と世帯の有無で画面を切り替える */
export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [householdId, setHouseholdId] = useState<string | null | undefined>(undefined);
  const [invite, setInvite] = useState<string | null>(null);
  const [netErr, setNetErr] = useState(false);

  // お知らせ用の Service Worker を登録(対応していないブラウザでは何もしない)
  useEffect(() => { registerSW().catch(() => {}); }, []);

  // 招待リンク(?invite=xxxx)を覚えておく
  useEffect(() => {
    const p = new URLSearchParams(window.location.search).get("invite");
    try {
      if (p) localStorage.setItem(INVITE_KEY, p);
      setInvite(p || localStorage.getItem(INVITE_KEY));
    } catch {
      setInvite(p);
    }
    if (p) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  useEffect(() => {
    if (!isConfigured) return;
    supabase.auth.getSession().then(({ data }) => {
      // 電波がなくてログインの更新ができないときは、保存してあるログイン情報で開く(見るだけ)
      if (!data.session && !isOnline()) {
        const saved = storedSession();
        if (saved) { setSession(saved); return; }
      }
      setSession(data.session);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // 所属している世帯を探す
  useEffect(() => {
    if (!session) { setHouseholdId(undefined); return; }
    // 電波がないときは、問い合わせずに前に使った家庭で開く
    if (!isOnline()) {
      const cached = recallHid(session.user.id);
      if (cached) { setHouseholdId(cached); return; }
    }
    supabase
      .from("household_members")
      .select("household_id")
      .eq("user_id", session.user.id)
      .order("joined_at")
      .limit(1)
      .then(({ data, error }) => {
        // 電波がないときは、前に使った家庭で開く
        if (error) {
          const cached = recallHid(session.user.id);
          if (cached) setHouseholdId(cached); else setNetErr(true);
          return;
        }
        const id = data?.[0]?.household_id ?? null;
        if (id) rememberHid(session.user.id, id);
        setHouseholdId(id);
      });
  }, [session]);

  const clearInvite = () => {
    try { localStorage.removeItem(INVITE_KEY); } catch {}
    setInvite(null);
  };

  if (!isConfigured) {
    return (
      <div className="center"><div className="card auth">
        <div className="logo">🔧</div>
        <h1>設定がまだです</h1>
        <p className="lead">Vercel の Environment Variables に<br /><code>NEXT_PUBLIC_SUPABASE_URL</code> と<br /><code>NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code><br />を入れて、もう一度デプロイしてください。</p>
      </div></div>
    );
  }
  if (netErr && householdId === undefined) {
    return (
      <div className="center"><div className="card auth">
        <div className="logo">📴</div>
        <h1>電波がありません</h1>
        <p className="lead">はじめて開くときは通信が必要です。<br />電波のある場所で、もう一度開いてください。</p>
        <button className="save" onClick={() => location.reload()}>もう一度読み込む</button>
      </div></div>
    );
  }
  if (session === undefined || (session && householdId === undefined)) {
    return <Spinner />;
  }
  if (!session) return <Auth hasInvite={Boolean(invite)} />;
  if (!householdId) {
    return (
      <Setup
        session={session}
        invite={invite}
        onDone={(id) => { clearInvite(); setHouseholdId(id); }}
      />
    );
  }
  return (
    <Main
      session={session}
      householdId={householdId}
      onLeft={() => setHouseholdId(null)}
    />
  );
}
