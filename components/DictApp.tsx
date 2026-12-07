"use client";
import NameParts from "./NameParts";
import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, supabase } from "@/lib/supabase";
import { iconSvg } from "@/lib/icons";
import { cacheDrop, hitLabel, lookupCode, lookupRetry } from "@/lib/dict";
import { CAT_STORE, FOOD_UNITS, S, guessFoodCat, lookupFood, pickCat } from "@/lib/logic";
import { DAILY_CATS, DAILY_UNITS, dailyUnitOf, guessDailyCat } from "@/lib/daily";
import type { Barcode, Category, Kind, Store } from "@/lib/types";
import Auth from "./Auth";
import Ico from "./Ico";
import Scanner from "./Scanner";
import BulkScanner, { type ScanFeedback } from "./BulkScanner";
import { loadQueue, saveQueue, type QItem } from "@/lib/dictQueue";
import Spinner from "./Spinner";
import DeleteAccount from "./DeleteAccount";
import { PACK_UNITS } from "./PackFields";

/** バーコード辞書づくりの簡易画面(/touroku)。在庫は作らず、バーコードと商品名だけ登録する(協力者の登録はすぐ辞書に載る) */

type Form = { code: string; name: string; kind: Kind; cat: string; unit: string; store: Store; pack: string; packUnit: string };
const empty = (kind: Kind = "food"): Form => ({ code: "", name: "", kind, cat: kind === "daily" ? "d_other" : "other", unit: "個", store: "room", pack: "", packUnit: "箱" });
/** 入数の入力 → 保存する値(2以上のときだけ) */
const packOf = (pack: string, packUnit: string) => {
  const n = Math.round(Number(pack));
  return n >= 2 && n <= 1000 ? { pack_size: n, pack_unit: packUnit || "箱" } : { pack_size: null, pack_unit: null };
};
const validCode = (c: string) => /^[0-9]{8,14}$/.test(c);
const STORES: Store[] = ["room", "fridge", "freezer", "vege"];
const INVITE_KEY = "food-stock-dict-invite";
type Status = { role: "admin" | "contributor" | "stopped" | "none"; code: string | null; listed: number; mine: number };
type Contributor = { user_id: string; name: string; invited_by_name: string; active: boolean; is_admin: boolean; votes: number };

function NameRule() {
  return (
    <div className="name-rule">
      <b>名前は3つに分けて入れます</b>
      <ol>
        <li><span>メーカー</span>パッケージのメーカー・ブランド名<small>明治、サントリー、花王</small></li>
        <li><span>商品名</span>いちばん大きく書いてある名前。味・種類も入れる<small>おいしい牛乳、ポテトチップス うすしお味、アタック 詰め替え</small></li>
        <li><span>内容量・個数</span>パッケージの表記のまま。数字を入れて単位ボタン<small>1000ml、60g、3個パック</small></li>
      </ol>
      <p>「いつもの」「大きいほう」のような自分だけのメモは書かないでください。</p>
    </div>
  );
}

/** 名前から、カテゴリ・単位・保存場所のおすすめ */
function guessAll(name: string, kind: Kind, cats: Category[]) {
  if (kind === "daily") return { cat: guessDailyCat(name) ?? "d_other", unit: dailyUnitOf(name) ?? "個", store: "room" as Store };
  const g = guessFoodCat(name), food = lookupFood(name);
  return { cat: pickCat(g, cats), unit: food?.unit ?? (g === "drink" ? "本" : "個"), store: (food?.st ?? (g ? CAT_STORE[g] : "room")) as Store };
}
/** 辞書づくりの登録。家庭のバーコード記憶(barcodes)とは別の表に入れる(在庫や本体アプリには影響しない) */
type DictEntry = { household_id: string; code: string; name: string; kind: Kind; cat: string; unit: string; store: Store; type: Barcode["type"];
  pack_size?: number | null; pack_unit?: string | null; updated_at?: string };
function makeEntry(hid: string, code: string, name: string, kind: Kind, cat: string, unit: string, store: Store,
  pack: { pack_size: number | null; pack_unit: string | null } = { pack_size: null, pack_unit: null }): DictEntry {
  const food = kind === "food" ? lookupFood(name) : null;
  return { household_id: hid, code, name, kind, cat, unit: unit.trim() || "個",
    store: kind === "daily" ? "room" : store, type: kind === "daily" ? "none" : (food?.type ?? "shomi"), ...pack };
}
/** 箱・パックのバーコードなら入数 */
function DictPack({ pack, packUnit, unit, onChange }: { pack: string; packUnit: string; unit: string; onChange: (pack: string, packUnit: string) => void }) {
  return (
    <label className="dict-pack">
      <span>箱・パックなら</span>
      <select value={packUnit} onChange={(e) => onChange(pack, e.target.value)}>
        {PACK_UNITS.map((x) => <option key={x} value={x}>{x}</option>)}
      </select>
      <input type="number" min={2} inputMode="numeric" value={pack} placeholder="—" onChange={(e) => onChange(e.target.value, packUnit)} />
      <span>{unit}入り</span>
    </label>
  );
}

export default function DictApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [hid, setHid] = useState<string | null | undefined>(undefined);
  const [cats, setCats] = useState<Category[]>([]);
  const [mine, setMine] = useState<DictEntry[]>([]);
  const [f, setF] = useState<Form>(empty());
  const fRef = useRef(f); fRef.current = f;
  // 読み取った商品が辞書に登録済みかどうか(me=自分が辞書づくりで登録、other=ほかの協力者が登録)
  const [known, setKnown] = useState<null | { who: "me" | "other"; name: string; at?: string | null }>(null);
  const [editMine, setEditMine] = useState(false);
  const [rep, setRep] = useState<null | { suggest: string; note: string; sent?: boolean }>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const loadingCode = useRef("");
  const [catTouched, setCatTouched] = useState(false);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [delCode, setDelCode] = useState<string | null>(null);
  const [guideOpen, setGuideOpen] = useState(true);
  const guideInit = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [joinCode, setJoinCode] = useState("");
  const [joinErr, setJoinErr] = useState("");
  const [queue, setQueueState] = useState<QItem[]>([]);
  const queueRef = useRef<QItem[]>([]);
  const [bulk, setBulk] = useState(false);
  const [people, setPeople] = useState<Contributor[] | null>(null);
  const uid = session?.user.id ?? "";

  // 招待リンク(?c=XXXX)を覚えておく
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("c");
    if (c) {
      try { localStorage.setItem(INVITE_KEY, c); } catch {}
      setJoinCode(c.toUpperCase());
      window.history.replaceState(null, "", window.location.pathname);
    } else {
      try { setJoinCode(localStorage.getItem(INVITE_KEY) ?? ""); } catch {}
    }
  }, []);

  const setQueue = (q: QItem[]) => { const saved = uid ? saveQueue(uid, q) : q; queueRef.current = saved; setQueueState(saved); };
  useEffect(() => { if (uid) { const q = loadQueue(uid); queueRef.current = q; setQueueState(q); } }, [uid]);

  const refreshStatus = async () => {
    const { data } = await supabase.rpc("dict_status");
    if (data) setStatus(data as Status);
    return data as Status | null;
  };
  const join = async (code: string) => {
    setJoinErr("");
    const c = code.trim().replace(/.*[?&]c=/, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
    if (!c) return;
    const { error } = await supabase.rpc("dict_join", { p_code: c });
    if (error) { setJoinErr("招待コードが見つかりません。もう一度確かめてください"); return; }
    try { localStorage.removeItem(INVITE_KEY); } catch {}
    await refreshStatus();
  };
  // 家庭が決まったら状態を取得。招待リンクで来た人は自動で参加
  useEffect(() => {
    if (!hid) return;
    (async () => {
      const st = await refreshStatus();
      let saved = ""; try { saved = localStorage.getItem(INVITE_KEY) ?? ""; } catch {}
      if (st?.role === "none" && saved) await join(saved);
    })();
  }, [hid]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isConfigured) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // 所属する家庭を探す。なければ「辞書づくり」用の家庭を自動で作る
  useEffect(() => {
    if (!session) { setHid(undefined); return; }
    (async () => {
      const { data } = await supabase.from("household_members").select("household_id").eq("user_id", session.user.id).order("joined_at").limit(1);
      let id = data?.[0]?.household_id as string | undefined;
      if (!id) {
        const name = (session.user.user_metadata?.display_name as string) || "協力者";
        const r = await supabase.rpc("create_household", { p_name: "辞書づくり", p_display_name: name });
        id = r.data as string | undefined;
      }
      setHid(id ?? null);
    })();
  }, [session]);

  useEffect(() => {
    if (!hid) return;
    supabase.from("households").select("categories").eq("id", hid).single().then(({ data }) => setCats((data?.categories ?? []) as Category[]));
    supabase.from("dict_entries").select("*").eq("household_id", hid).order("updated_at", { ascending: false })
      .then(({ data }) => {
        const xs = (Array.isArray(data) ? data : []) as DictEntry[];
        setMine(xs);
        // 何か登録したことがある人には、説明は閉じた状態で出す
        if (!guideInit.current) { guideInit.current = true; if (xs.length) setGuideOpen(false); }
      });
  }, [hid]);

  const catList0 = cats.length ? cats : [{ id: "other", name: "その他", icon: "📦" }];
  const set = (x: Partial<Form>) => setF((o) => ({ ...o, ...x }));
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg((v) => (v === m ? "" : v)), 3500); };

  // 名前からカテゴリ・保存場所・単位を推測(自分で選んだあとは変えない)
  const onName = (name: string) => {
    const x: Partial<Form> = { name };
    if (!catTouched) {
      if (f.kind === "daily") x.cat = guessDailyCat(name) ?? "d_other";
      else {
        const food = lookupFood(name);
        const g = guessFoodCat(name, f.unit);
        if (g) x.cat = pickCat(g, catList0);
        x.store = food ? (food.st as Store) : g ? CAT_STORE[g] : "room";
      }
    }
    set(x);
  };

  const load = async (code: string) => {
    setCatTouched(false); setDelCode(null); setKnown(null); setEditMine(false); setRep(null);
    loadingCode.current = code;
    // 読み取ったらすぐ番号を入れて「調べています」(名前はあとから入る)
    setF((o) => ({ ...empty(o.kind), code }));
    setNote("🔍 読み取りました。名前を調べています…");
    setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    // ① 自分が辞書づくりで登録済み
    const own = mine.find((b) => b.code === code);
    if (own) {
      setF({ code, name: own.name, kind: own.kind ?? "food", cat: own.cat, unit: own.unit, store: own.store,
        pack: own.pack_size ? String(own.pack_size) : "", packUnit: own.pack_unit ?? "箱" });
      setCatTouched(true);
      setKnown({ who: "me", name: own.name, at: own.updated_at });
      setNote("");
      return;
    }
    // ② ほかの協力者が登録済み(みんなの辞書に載っている)
    const { data: listed } = await supabase.rpc("dict_listed_entry", { p_code: code });
    if (loadingCode.current !== code) return;
    const le = (Array.isArray(listed) ? listed[0] : null) as { name: string; updated_at?: string } | null;
    if (le?.name) {
      setKnown({ who: "other", name: le.name, at: le.updated_at });
      setNote("");
      return;
    }
    // ③ 商品データベース / ④ どこにもない
    let { hit, slow } = await lookupCode(code);
    if (loadingCode.current !== code) return;
    if (!hit && slow) {
      setNote("⏳ 商品データベースの返事が遅れています。自動で調べ直しています…(先に名前を入れてもOK)");
      hit = await lookupRetry(code);
      if (loadingCode.current !== code) return;
      if (hit && fRef.current.name.trim()) { setNote(`${hitLabel(hit)}では「${hit.name}」でした。入れた名前のままでも大丈夫です`); return; }
      slow = !hit;
    }
    if (hit) {
      setF({ code, name: hit.name, kind: (hit.kind as Kind) ?? "food", cat: hit.cat ?? "other", unit: hit.unit ?? "個", store: (hit.store as Store) ?? "room",
        pack: hit.pack_size ? String(hit.pack_size) : "", packUnit: hit.pack_unit ?? "箱" });
      setCatTouched(true);
      setNote(`${hitLabel(hit)}の名前です。合っていればそのまま登録してください`);
    } else {
      setNote(slow ? "商品データベースから返事がありませんでした。名前を入れてください" : "初めての商品です。名前を入れてください");
      setTimeout(() => nameRef.current?.focus(), 100);
    }
  };

  // ほかの協力者が登録した名前が違うとき:管理者に知らせる
  const sendReport = async () => {
    if (!rep || !f.code) return;
    const sgt = rep.suggest.trim().replace(/\s+/g, " ");
    if (!sgt) { flash("正しい名前を入れてください"); return; }
    setBusy(true);
    const { error } = await supabase.rpc("dict_report", { p_code: f.code, p_suggest: sgt, p_note: rep.note.trim() || null });
    setBusy(false);
    if (error) {
      flash(/too many/.test(error.message) ? "知らせが多すぎます。管理者が確認するまで待ってください" : "送れませんでした:" + error.message);
      return;
    }
    setRep({ ...rep, sent: true });
    flash("管理者に知らせました。ありがとうございます");
  };
  const nextScan = () => { setF(empty(f.kind)); setKnown(null); setRep(null); setNote(""); setScanning(true); };

  const save = async () => {
    if (!hid) return;
    const code = f.code.trim(), name = f.name.trim().replace(/\s+/g, " ");
    if (!validCode(code)) { flash("バーコードの番号は8〜14桁の数字です"); return; }
    if (!name) { nameRef.current?.focus(); return; }
    setBusy(true);
    const bc = makeEntry(hid, code, name, f.kind, f.cat, f.unit, f.store, packOf(f.pack, f.packUnit));
    const { error } = await supabase.from("dict_entries").upsert(bc);
    setBusy(false);
    if (!error) cacheDrop(code);
    if (error) { flash("保存できませんでした:" + error.message); return; }
    setMine((xs) => [bc, ...xs.filter((x) => x.code !== code)]);
    flash(`「${name}」を登録しました` + (f.cat === "d_med" ? "(薬はみんなの辞書には載りません)" : ""));
    setF(empty(f.kind)); setNote(""); setCatTouched(false); setKnown(null); setEditMine(false);
    setQueue(queueRef.current.filter((q) => q.code !== code));
    refreshStatus();
  };

  /* ---------- まとめて読み取り ---------- */
  const onBulkScan = async (code: string, photo: string): Promise<ScanFeedback> => {
    const own = mine.find((b) => b.code === code);
    if (own) return { label: `登録済み:${own.name}`, tone: "known" };
    if (queueRef.current.some((q) => q.code === code)) return { label: "読み取り済み(名前待ち)", tone: "dup" };
    const { data: listed } = await supabase.rpc("dict_listed_entry", { p_code: code });
    const le = (Array.isArray(listed) ? listed[0] : null) as { name: string } | null;
    if (le?.name) return { label: `登録済み(みんなの辞書):${le.name}`, tone: "known" };
    const { hit, slow } = await lookupCode(code);
    const item: QItem = { code, photos: photo ? [photo] : [], name: hit?.name ?? "", kind: (hit?.kind as Kind) ?? "food", fromDict: Boolean(hit), at: Date.now(),
      pack_size: hit?.pack_size ?? null, pack_unit: hit?.pack_unit ?? null };
    setQueue([item, ...queueRef.current]);
    if (!hit && slow) {
      // 返事が遅かった:裏で調べ直して、見つかったら名前を入れておく
      lookupRetry(code).then((h) => {
        if (!h) return;
        setQueue(queueRef.current.map((q) => (q.code === code && !q.name
          ? { ...q, name: h.name, kind: (h.kind as Kind) ?? q.kind, fromDict: true, pack_size: h.pack_size ?? null, pack_unit: h.pack_unit ?? null } : q)));
      });
      return { label: "名前を調べています(見つかったら自動で入ります)", tone: "new" };
    }
    return hit ? { label: `${hitLabel(hit)}:${hit.name}`, tone: "dict" } : { label: "新しい商品(名前はあとで)", tone: "new" };
  };
  const onExtraPhoto = (code: string, p: string) =>
    setQueue(queueRef.current.map((q) => (q.code === code ? { ...q, photos: [...q.photos, p].slice(-3) } : q)));
  const registerQ = async (q: QItem, name: string, kind: Kind, cat: string, unit: string, store: Store, pack = "", packUnit = "箱") => {
    if (!hid) return false;
    const n = name.trim().replace(/\s+/g, " ");
    if (!n) return false;
    const bc = makeEntry(hid, q.code, n, kind, cat, unit, store, packOf(pack, packUnit));
    const { error } = await supabase.from("dict_entries").upsert(bc);
    if (error) { flash("保存できませんでした:" + error.message); return false; }
    cacheDrop(q.code);
    setMine((xs) => [bc, ...xs.filter((x) => x.code !== q.code)]);
    setQueue(queueRef.current.filter((x) => x.code !== q.code));
    flash(`「${n}」を登録しました`);
    refreshStatus();
    return true;
  };
  const dropQ = (code: string) => setQueue(queueRef.current.filter((x) => x.code !== code));

  /* ---------- 管理者:協力者 ---------- */
  const loadPeople = async () => {
    const { data } = await supabase.rpc("dict_contributors");
    setPeople((data ?? []) as Contributor[]);
  };
  const setActive = async (p: Contributor, active: boolean, withInvited = false) => {
    await supabase.rpc("dict_set_active", { p_user: p.user_id, p_active: active, p_with_invited: withInvited });
    await loadPeople(); refreshStatus();
  };
  const inviteUrl = status?.code ? `${typeof window !== "undefined" ? window.location.origin : ""}/touroku?c=${status.code}` : "";
  const shareInvite = async () => {
    const text = `バーコード辞書づくりを手伝ってくれたらうれしいです!\nこのリンクから参加できます:\n${inviteUrl}`;
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch { return; }
    try { await navigator.clipboard.writeText(inviteUrl); flash("招待リンクをコピーしました"); } catch { flash(inviteUrl); }
  };

  const remove = async (code: string) => {
    if (delCode !== code) { setDelCode(code); return; }
    await supabase.from("dict_entries").delete().eq("household_id", hid!).eq("code", code);
    setMine((xs) => xs.filter((x) => x.code !== code)); setDelCode(null);
    flash("消しました");
  };

  if (!isConfigured) return <div className="center"><div className="card auth"><h1>設定がまだです</h1></div></div>;
  if (session === undefined || (session && hid === undefined)) return <Spinner />;
  if (!session) return <Auth hasInvite={Boolean(joinCode)} title="バーコード辞書づくり" lead={(joinCode ? "招待されています。アカウントを作ると参加できます。\n" : "") + "商品のバーコードと名前を登録して、\nみんなの辞書を育てるお手伝いをする画面です。"} />;
  if (!hid) return <div className="center"><div className="card auth"><h1>準備できませんでした</h1><p className="lead">時間をおいて開き直してください</p></div></div>;
  if (!status) return <Spinner />;
  if (status.role === "none" || status.role === "stopped") {
    return (
      <div className="center"><div className="card auth">
        <div className="logo"><Ico h={iconSvg("can", 56)} /></div>
        <h1>バーコード辞書づくり</h1>
        {status.role === "stopped" ? (
          <p className="lead">この登録は今止められています。<br />くわしくは招待してくれた人に聞いてください。</p>
        ) : (
          <>
            <p className="lead">参加には<b>招待コード</b>が必要です。<br />招待してくれた人から届いたリンクを開くか、コードを入れてください。</p>
            {joinErr && <div className="err">{joinErr}</div>}
            <div className="f"><label>招待コード(10文字)</label>
              <input value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="例:A1B2C3D4E5" autoCapitalize="characters" /></div>
            <button className="save" onClick={() => join(joinCode)}>参加する</button>
          </>
        )}
        <button className="link" onClick={() => supabase.auth.signOut()}>ログアウト</button>
      </div></div>
    );
  }

  const catList = f.kind === "daily" ? DAILY_CATS : (cats.length ? cats : [{ id: "other", name: "その他", icon: "📦" }]);
  const units = f.kind === "daily" ? DAILY_UNITS : FOOD_UNITS;

  return (
    <div className="dict">
      <header className="dict-head">
        <Ico h={iconSvg("can", 30)} />
        <div><b>バーコード辞書づくり</b><small>あなたの登録 {mine.length}件{status.role === "admin" ? "・管理者" : ""}</small></div>
        <button className="dict-out" onClick={() => supabase.auth.signOut()}>ログアウト</button>
      </header>

      <p className="dict-sep">ここで登録しても、おうちの<b>在庫には入りません</b>。そのかわり、本体アプリでこのバーコードを読むと、ここで登録した名前がすぐ出ます。</p>

      <div className="dict-stats">
        <div><b>{status.listed}</b><small>みんなの辞書に<br />載った商品</small></div>
        <div><b>{mine.length}</b><small>あなたが<br />登録した商品</small></div>
        <div><b>{queue.length}</b><small>名前待ち</small></div>
      </div>

      <details className="dict-guide" open={guideOpen} onToggle={(e) => setGuideOpen((e.target as HTMLDetailsElement).open)}>
        <summary>使い方と名前の書き方(はじめに読んでね)</summary>

        <h4>このページでやること</h4>
        <p>家にある食品や日用品のバーコードを読み取って、<b>正しい商品名</b>を登録するだけです。集まった名前は「みんなの辞書」になり、アプリでバーコードを読んだときに名前が自動で入るようになります。</p>

        <h4>登録のしかた</h4>
        <ol>
          <li><b>「読み取って登録」</b>を押して、バーコードをカメラへ。読めたらすぐ番号が入り、名前を調べ始めます。</li>
          <li>名前が自動で入ったら、合っているか確かめて<b>「登録する」</b>。出てこなければ、メーカー・商品名・内容量を入れて登録します。</li>
          <li><b>「✅ 登録済み」</b>と出たら、登録しなくてOKです。ほかの人が登録した名前が違うときは<b>「名前が違う」</b>で管理者に知らせてください。</li>
        </ol>

        <h4>たくさんあるとき</h4>
        <ol>
          <li>下の<b>「まとめて読み取る」</b>で、バーコードを次々にカメラへ。読めたら「ピッ」と鳴り、写真も自動で残ります。
            <span className="dict-sub">バーコードの近くに商品名が写らないものは、「表も撮る」でパッケージの表も撮っておくと、あとで分かりやすいです。</span></li>
          <li>読み終わったら<b>「終わる」</b>。<b>「名前を入れる」</b>の一覧に写真つきで並ぶので、見ながら名前を入れて登録します。</li>
        </ol>
        <p className="dict-small">写真はこのスマホの中だけに保存され、登録すると消えます。サーバーには送りません。</p>

        <h4>名前の入力をラクにするコツ</h4>
        <ul>
          <li><b>iPhone</b>:名前の入力欄をタップ → もう一度タップして出るメニューの<b>「テキストをスキャン」</b>(またはキーボードのスキャンのマーク) → パッケージの商品名にカメラを向けて、文字を選ぶとそのまま入ります。</li>
          <li><b>Android</b>:Googleレンズでパッケージの文字をコピーして、貼り付けます。</li>
        </ul>

        <h4>1つずつ登録する/番号を手で入れる</h4>
        <p>下の「1つずつ登録する」を開くと、1商品ずつ読み取って、その場で名前まで入れられます。バーコードが読めないときは、バーコードの下の数字(13桁など)を手で入れられます。</p>

        <h4>名前の書き方(いちばん大事)</h4>
        <p>みんなが<b>同じ書き方</b>にそろえると、辞書が探しやすく、間違いにも気づきやすくなります。名前は<b>「メーカー」「商品名」「内容量・個数」の3つの欄</b>に分けて入れます。つなげた名前は自動で作られます。</p>
        <table className="dict-ex">
          <thead><tr><th>欄</th><th>書くこと</th><th>例</th></tr></thead>
          <tbody>
            <tr><td><b>メーカー</b></td><td>メーカー名かブランド名。わからなければ空でOK</td><td>明治 / サントリー / 花王</td></tr>
            <tr><td><b>商品名</b>(必須)</td><td>パッケージでいちばん大きい名前。<b>味・種類・詰め替え</b>なども入れる</td><td>おいしい牛乳 / ポテトチップス うすしお味 / アタック 詰め替え</td></tr>
            <tr><td><b>内容量・個数</b></td><td><b>表記のまま</b>。1Lなら「1L」、1000mlなら「1000ml」。数字を入れて単位ボタンを押すと楽</td><td>1000ml / 60g / 3個パック / 12ロール</td></tr>
          </tbody>
        </table>
        <table className="dict-ex">
          <thead><tr><th>○ できあがる名前</th><th>✕ よくない例</th></tr></thead>
          <tbody>
            <tr><td>サントリー 天然水 550ml</td><td>水</td></tr>
            <tr><td>森永 焼プリン 3個パック</td><td>プリン</td></tr>
            <tr><td>明治 おいしい牛乳 1000ml</td><td>牛乳(大)</td></tr>
            <tr><td>カルビー ポテトチップス うすしお味 60g</td><td>ポテチ</td></tr>
            <tr><td>花王 アタック 詰め替え 1.6kg</td><td>洗剤 いつもの</td></tr>
          </tbody>
        </table>
        <ul>
          <li>同じ商品でも<b>容量が違えば別の商品</b>です(500mlと2Lは別のバーコード)。容量は必ず入れてください</li>
          <li>「いつもの」「〇〇用」のような<b>自分だけのメモは書かない</b></li>
          <li>自動で名前が入ったときも、<b>3つの欄が正しいか確認</b>してから登録してください</li>
        </ul>
        <p className="dict-small">全角・半角、大文字・小文字、スペースの数の違いは気にしなくて大丈夫です(同じ名前として数えます)。</p>

        <h4>単位について</h4>
        <p>単位は<b>数えるときの単位</b>です(本・個・袋・箱 など)。550mlのペットボトルなら、容量は名前に入れて、単位は「本」にします。</p>

        <h4>まちがえたとき</h4>
        <p>下の「登録した商品」をタップすると直せます。同じバーコードをもう一度読んでも直せます。「消す」は2回押すと消えます。</p>

        <h4>よくある質問</h4>
        <dl className="dict-faq">
          <dt>いつ辞書に載るの?</dt>
          <dd>ここで登録したら、すぐに載ります(薬を除く)。名前の間違いは、管理者があとから直します。</dd>
          <dt>何が共有されるの?</dt>
          <dd>バーコードの番号・商品名・カテゴリ・単位・保存方法だけです。家の在庫や置き場所は共有されません。誰が登録したかは、ほかの利用者には見えません(管理者は、直すときのために見られます)。</dd>
          <dt>薬は?</dt>
          <dd>日用品の「薬」カテゴリにしたものは、辞書に載りません。</dd>
          <dt>おうちの在庫に入っちゃう?</dt>
          <dd>在庫には入りません。ただ、本体アプリでこのバーコードを読むと、ここで登録した名前がすぐ出ます。ここで直したり消したりすると、それも反映されます。</dd>
          <dt>同じ商品を2回読んだら?</dt>
          <dd>「登録済みの商品です」と出るので、そのままでOKです。</dd>
        </dl>
        <button className="dict-close" onClick={() => setGuideOpen(false)}>わかった、はじめる</button>
      </details>

      <button className="scan-btn dict-scan" onClick={() => { setKnown(null); setRep(null); setScanning(true); }}>
        <span className="ic"><Ico h={iconSvg("camera", 30)} /></span><span><b>読み取って登録</b><small>1つずつ。読んだらすぐ名前を確かめる</small></span>
      </button>

      <div className="card dict-form" ref={formRef}>
        {known ? (
          <div className={"dict-known" + (known.who === "other" ? " other" : "")}>
            <div className="dk-mark">✅ 登録済み</div>
            <b>{known.name}</b>
            <small>{f.code}・{known.who === "me" ? `あなたが${known.at ? new Date(known.at).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" }) + "に" : ""}登録` : "ほかの協力者が登録"}</small>
            {known.who === "me" && !editMine && (
              <div className="dk-acts">
                <button className="dk-btn primary" onClick={nextScan}>📷 次を読み取る</button>
                <button className="dk-btn" onClick={() => setEditMine(true)}>直す</button>
              </div>
            )}
            {known.who === "other" && !rep && (
              <div className="dk-acts">
                <button className="dk-btn primary" onClick={nextScan}>📷 次を読み取る</button>
                <button className="dk-btn" onClick={() => setRep({ suggest: known.name, note: "" })}>名前が違う(管理者に知らせる)</button>
              </div>
            )}
            {known.who === "other" && rep && !rep.sent && (
              <div className="dk-report">
                <label>正しい名前<input value={rep.suggest} maxLength={60} onChange={(e) => setRep({ ...rep, suggest: e.target.value })} /></label>
                <label>ひとこと(なくてもOK)<input value={rep.note} maxLength={200} placeholder="例:内容量が120gではなく100g" onChange={(e) => setRep({ ...rep, note: e.target.value })} /></label>
                <div className="dk-acts">
                  <button className="dk-btn primary" disabled={busy} onClick={sendReport}>{busy ? "送信中…" : "管理者に知らせる"}</button>
                  <button className="dk-btn" onClick={() => setRep(null)}>やめる</button>
                </div>
                <p className="dict-small">みんなの辞書の名前は、管理者が確かめてから直します。</p>
              </div>
            )}
            {known.who === "other" && rep?.sent && (
              <div className="dk-acts">
                <span className="dk-sent">📮 管理者に知らせました</span>
                <button className="dk-btn primary" onClick={nextScan}>📷 次を読み取る</button>
              </div>
            )}
          </div>
        ) : null}
        {(!known || (known.who === "me" && editMine)) && (<>


        {note && <div className="dict-note">{note}</div>}
        <div className="seg">
          <button className={f.kind === "food" ? "on" : ""} onClick={() => { set({ kind: "food", cat: "other", unit: "個" }); setCatTouched(false); }}>食品</button>
          <button className={f.kind === "daily" ? "on" : ""} onClick={() => { set({ kind: "daily", cat: guessDailyCat(f.name) ?? "d_other", unit: "個" }); setCatTouched(false); }}>日用品</button>
        </div>
        <div className="f"><label>バーコードの番号</label>
          <input inputMode="numeric" value={f.code} placeholder="読み取ると自動で入ります"
            onChange={(e) => set({ code: e.target.value.replace(/[^0-9]/g, "") })}
            onBlur={() => { if (validCode(f.code) && !f.name) load(f.code); }} /></div>
        <NameRule />
        <NameParts ref={nameRef} value={f.name} onChange={onName} />
        <div className="dict-row">
          <label className="pill-select"><span>カテゴリ:{catList.find((c) => c.id === f.cat)?.name ?? "その他"}</span>
            <select value={f.cat} onChange={(e) => { set({ cat: e.target.value }); setCatTouched(true); }}>
              {catList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
          <label className="pill-select"><span>単位:{f.unit}</span>
            <select value={units.includes(f.unit) ? f.unit : ""} onChange={(e) => set({ unit: e.target.value })}>
              {!units.includes(f.unit) && <option value="">{f.unit}</option>}
              {units.map((u) => <option key={u} value={u}>{u}</option>)}
            </select></label>
          <DictPack pack={f.pack} packUnit={f.packUnit} unit={f.unit} onChange={(pack, packUnit) => set({ pack, packUnit })} />
          {f.kind === "food" && (
            <label className="pill-select"><span>保存:{S[f.store]}</span>
              <select value={f.store} onChange={(e) => set({ store: e.target.value as Store })}>
                {STORES.map((s) => <option key={s} value={s}>{S[s]}</option>)}
              </select></label>
          )}
        </div>
        <button className="save" disabled={busy} onClick={save}>{busy ? "…" : known?.who === "me" ? "直して保存" : "登録する"}</button>
        </>)}
      </div>

      <button className="dict-bulk-btn" onClick={() => setBulk(true)}>
        <Ico h={iconSvg("camera", 18)} /> たくさんあるとき:まとめて読み取る<small>名前はあとで・写真つき</small>
      </button>

      {queue.length > 0 && (
        <div className="dict-queue">
          <h3>名前を入れる({queue.length}件)</h3>
          <NameRule />
          <p className="dict-tip">💡 iPhoneは名前の欄をもう一度タップ →「テキストをスキャン」で、パッケージの文字をそのまま入れられます</p>
          {queue.map((q) => <QCard key={q.code} q={q} cats={catList0} onSave={registerQ} onDrop={dropQ} />)}
        </div>
      )}

      {mine.length > 0 && (
        <div className="dict-list">
          <h3>登録した商品</h3>
          {mine.slice(0, 50).map((b) => (
            <div key={b.code} className="dict-item">
              <button className="dict-edit" onClick={() => load(b.code)}>
                <b>{b.name}</b><small>{b.code}・{b.kind === "daily" ? "日用品" : "食品"}</small>
              </button>
              <button className={"dict-del" + (delCode === b.code ? " on" : "")} onClick={() => remove(b.code)}>
                {delCode === b.code ? "もう一度で消す" : "消す"}
              </button>
            </div>
          ))}
        </div>
      )}

      {status.code && (
        <details className="dict-invite">
          <summary>友達を招待する</summary>
          <p>このリンクを送ると、友達も辞書づくりに参加できます。あなたが招待したことが記録されるので、信頼できる人にだけ送ってください。</p>
          <div className="dict-link">{inviteUrl}</div>
          <p className="dict-small">招待コード:<b>{status.code}</b></p>
          <button className="save" onClick={shareInvite}>リンクを送る/コピー</button>
        </details>
      )}

      {status.role === "admin" && (
        <details className="dict-invite" onToggle={(e) => { if ((e.target as HTMLDetailsElement).open) loadPeople(); }}>
          <summary>協力者の管理(管理者だけ)</summary>
          <p className="dict-small">変な登録をする人がいたら「止める」。止めた人の登録は辞書の票に数えられなくなります。「招待した人も」はその人が招待した人もまとめて止めます。</p>
          {people === null ? <p>読み込み中…</p> : people.map((p) => (
            <div key={p.user_id} className={"dict-person" + (p.active ? "" : " off")}>
              <div><b>{p.name || "(名前なし)"}{p.is_admin ? "(管理者)" : ""}</b>
                <small>{p.invited_by_name ? `${p.invited_by_name}さんの招待・` : ""}登録 {p.votes}件{p.active ? "" : "・停止中"}</small></div>
              {!p.is_admin && (p.active ? (
                <span className="dict-person-btns">
                  <button onClick={() => setActive(p, false)}>止める</button>
                  <button onClick={() => setActive(p, false, true)}>招待した人も</button>
                </span>
              ) : <button onClick={() => setActive(p, true)}>戻す</button>)}
            </div>
          ))}
        </details>
      )}

      <details className="dict-invite">
        <summary>アカウント</summary>
        <p className="dict-small">{session.user.email}</p>
        <DeleteAccount />
        <p className="auth-links"><a href="/terms" target="_blank" rel="noopener">利用規約</a>・<a href="/privacy" target="_blank" rel="noopener">プライバシーポリシー</a></p>
        <p className="credit">商品情報:TanaHaru Networks</p>
      </details>

      <div className={"toast" + (msg ? " show" : "")}>{msg}</div>

      {bulk && <BulkScanner onScan={onBulkScan} onExtraPhoto={onExtraPhoto} onClose={() => setBulk(false)} />}

      {scanning && (
        <Scanner onClose={() => setScanning(false)} onResult={(code) => { setScanning(false); load(code); }} />
      )}
    </div>
  );
}

/** 名前待ちの1件:写真を見ながら名前を入れて登録 */
function QCard({ q, cats, onSave, onDrop }: {
  q: QItem; cats: Category[];
  onSave: (q: QItem, name: string, kind: Kind, cat: string, unit: string, store: Store, pack?: string, packUnit?: string) => Promise<boolean>;
  onDrop: (code: string) => void;
}) {
  const [name, setName] = useState(q.name);
  const [kind, setKind] = useState<Kind>(q.kind);
  const [touched, setTouched] = useState(false);
  const [g, setG] = useState(() => guessAll(q.name, q.kind, cats));
  const [big, setBig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [del, setDel] = useState(false);
  const [pack, setPack] = useState(q.pack_size ? String(q.pack_size) : "");
  const [packUnit, setPackUnit] = useState(q.pack_unit ?? "箱");
  const upd = (n: string, k: Kind) => { setName(n); setKind(k); if (!touched) setG(guessAll(n, k, cats)); };
  const catList = kind === "daily" ? DAILY_CATS : cats;
  const units = kind === "daily" ? DAILY_UNITS : FOOD_UNITS;
  return (
    <div className="qcard">
      <div className="qphotos">
        {q.photos.length ? q.photos.map((p, i) => <img key={i} src={p} alt="" onClick={() => setBig(big === p ? null : p)} />)
          : <div className="qnophoto">写真なし</div>}
      </div>
      {big && <img className="qbig" src={big} alt="" onClick={() => setBig(null)} />}
      <div className="qmeta">{q.code}{q.fromDict ? "・自動で入った名前" : ""}</div>
      <NameParts compact value={name} onChange={(v) => upd(v, kind)} />
      <div className="dict-row">
        <span className="seg mini">
          <button className={kind === "food" ? "on" : ""} onClick={() => upd(name, "food")}>食品</button>
          <button className={kind === "daily" ? "on" : ""} onClick={() => upd(name, "daily")}>日用品</button>
        </span>
        <label className="pill-select"><span>{catList.find((c) => c.id === g.cat)?.name ?? "その他"}</span>
          <select value={g.cat} onChange={(e) => { setTouched(true); setG({ ...g, cat: e.target.value }); }}>
            {catList.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select></label>
        <label className="pill-select"><span>単位:{g.unit}</span>
          <select value={units.includes(g.unit) ? g.unit : ""} onChange={(e) => { setTouched(true); setG({ ...g, unit: e.target.value }); }}>
            {!units.includes(g.unit) && <option value="">{g.unit}</option>}
            {units.map((u) => <option key={u} value={u}>{u}</option>)}
          </select></label>
        <DictPack pack={pack} packUnit={packUnit} unit={g.unit} onChange={(a, b) => { setPack(a); setPackUnit(b); }} />
      </div>
      <div className="qbtns">
        <button className={"dict-del" + (del ? " on" : "")} onClick={() => (del ? onDrop(q.code) : setDel(true))}>{del ? "もう一度で消す" : "消す"}</button>
        <button className="qsave" disabled={!name.trim() || busy}
          onClick={async () => { setBusy(true); const ok = await onSave(q, name, kind, g.cat, g.unit, g.store, pack, packUnit); if (!ok) setBusy(false); }}>
          {busy ? "…" : "登録"}
        </button>
      </div>
    </div>
  );
}
