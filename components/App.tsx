"use client";
import Spinner from "./Spinner";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, supabase } from "@/lib/supabase";
import Auth from "./Auth";
import Setup from "./Setup";
import Main from "./Main";
import { registerSW } from "@/lib/push";

const INVITE_KEY = "food-stock-pending-invite";

/** ログイン状態と世帯の有無で画面を切り替える */
export default function App() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [householdId, setHouseholdId] = useState<string | null | undefined>(undefined);
  const [invite, setInvite] = useState<string | null>(null);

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
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // 所属している世帯を探す
  useEffect(() => {
    if (!session) { setHouseholdId(undefined); return; }
    supabase
      .from("household_members")
      .select("household_id")
      .eq("user_id", session.user.id)
      .order("joined_at")
      .limit(1)
      .then(({ data }) => setHouseholdId(data?.[0]?.household_id ?? null));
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
