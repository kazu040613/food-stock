"use client";
import { useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { isConfigured, supabase } from "@/lib/supabase";
import { iconSvg } from "@/lib/icons";
import { lookupShared } from "@/lib/dict";
import { FOOD_UNITS, S, lookupFood } from "@/lib/logic";
import { DAILY_CATS, DAILY_UNITS, guessDailyCat } from "@/lib/daily";
import type { Barcode, Category, Kind, Store } from "@/lib/types";
import Auth from "./Auth";
import Ico from "./Ico";
import Scanner from "./Scanner";
import Spinner from "./Spinner";

/** バーコード辞書づくり専用の簡易画面(/touroku)。在庫は作らず、バーコードと商品名だけ登録する */

type Form = { code: string; name: string; kind: Kind; cat: string; unit: string; store: Store };
const empty = (kind: Kind = "food"): Form => ({ code: "", name: "", kind, cat: kind === "daily" ? "d_other" : "other", unit: "個", store: "room" });
const validCode = (c: string) => /^[0-9]{8,14}$/.test(c);
const STORES: Store[] = ["room", "fridge", "freezer", "vege"];

export default function DictApp() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [hid, setHid] = useState<string | null | undefined>(undefined);
  const [cats, setCats] = useState<Category[]>([]);
  const [mine, setMine] = useState<Barcode[]>([]);
  const [f, setF] = useState<Form>(empty());
  const [catTouched, setCatTouched] = useState(false);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [delCode, setDelCode] = useState<string | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);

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
    supabase.from("barcodes").select("*").eq("household_id", hid).order("updated_at", { ascending: false })
      .then(({ data }) => setMine((data ?? []) as Barcode[]));
  }, [hid]);

  const set = (x: Partial<Form>) => setF((o) => ({ ...o, ...x }));
  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg((v) => (v === m ? "" : v)), 3500); };

  // 名前からカテゴリ・保存場所・単位を推測(自分で選んだあとは変えない)
  const onName = (name: string) => {
    const x: Partial<Form> = { name };
    if (!catTouched) {
      if (f.kind === "daily") x.cat = guessDailyCat(name) ?? "d_other";
      else {
        const food = lookupFood(name);
        if (food) { x.cat = food.cat; x.store = food.st as Store; }
      }
    }
    set(x);
  };

  const load = async (code: string) => {
    setCatTouched(false); setDelCode(null);
    const own = mine.find((b) => b.code === code);
    if (own) {
      setF({ code, name: own.name, kind: own.kind ?? "food", cat: own.cat, unit: own.unit, store: own.store });
      setCatTouched(true);
      setNote("登録済みの商品です。直して保存できます");
      return;
    }
    const hit = await lookupShared(code);
    if (hit) {
      setF({ code, name: hit.name, kind: (hit.kind as Kind) ?? "food", cat: hit.cat ?? "other", unit: hit.unit ?? "個", store: (hit.store as Store) ?? "room" });
      setCatTouched(true);
      setNote("みんなの辞書の名前です。合っていればそのまま保存してください");
    } else {
      setF((o) => ({ ...empty(o.kind), code }));
      setNote("初めての商品です。名前を入れてください");
      setTimeout(() => nameRef.current?.focus(), 100);
    }
  };

  const save = async () => {
    if (!hid) return;
    const code = f.code.trim(), name = f.name.trim().replace(/\s+/g, " ");
    if (!validCode(code)) { flash("バーコードの番号は8〜14桁の数字です"); return; }
    if (!name) { nameRef.current?.focus(); return; }
    setBusy(true);
    const food = f.kind === "food" ? lookupFood(name) : null;
    const bc: Barcode = {
      household_id: hid, code, name, kind: f.kind, cat: f.cat, unit: f.unit.trim() || "個", place: null,
      store: f.kind === "daily" ? "room" : f.store, type: f.kind === "daily" ? "none" : (food?.type ?? "shomi"), est: null,
    };
    const { error } = await supabase.from("barcodes").upsert(bc);
    setBusy(false);
    if (error) { flash("保存できませんでした:" + error.message); return; }
    setMine((xs) => [bc, ...xs.filter((x) => x.code !== code)]);
    flash(`「${name}」を登録しました` + (f.cat === "d_med" ? "(薬はみんなの辞書には載りません)" : ""));
    setF(empty(f.kind)); setNote(""); setCatTouched(false);
  };

  const remove = async (code: string) => {
    if (delCode !== code) { setDelCode(code); return; }
    await supabase.from("barcodes").delete().eq("household_id", hid!).eq("code", code);
    setMine((xs) => xs.filter((x) => x.code !== code)); setDelCode(null);
    flash("消しました");
  };

  if (!isConfigured) return <div className="center"><div className="card auth"><h1>設定がまだです</h1></div></div>;
  if (session === undefined || (session && hid === undefined)) return <Spinner />;
  if (!session) return <Auth hasInvite={false} title="バーコード辞書づくり" lead={"商品のバーコードと名前を登録して、\nみんなの辞書を育てるお手伝いをする画面です。"} />;
  if (!hid) return <div className="center"><div className="card auth"><h1>準備できませんでした</h1><p className="lead">時間をおいて開き直してください</p></div></div>;

  const catList = f.kind === "daily" ? DAILY_CATS : (cats.length ? cats : [{ id: "other", name: "その他", icon: "📦" }]);
  const units = f.kind === "daily" ? DAILY_UNITS : FOOD_UNITS;

  return (
    <div className="dict">
      <header className="dict-head">
        <Ico h={iconSvg("can", 30)} />
        <div><b>バーコード辞書づくり</b><small>登録 {mine.length}件</small></div>
        <button className="dict-out" onClick={() => supabase.auth.signOut()}>ログアウト</button>
      </header>

      <details className="dict-guide">
        <summary>使い方と名前の書き方</summary>
        <ol>
          <li>「バーコードを読み取る」で商品のバーコードを読みます</li>
          <li>名前を<b>「メーカー 商品名 容量」</b>の形で入れます<br />例:サントリー 天然水 550ml / 森永 焼プリン 3個パック</li>
          <li>「登録する」を押したら、次の商品へ</li>
        </ol>
        <p>2家庭以上が同じ名前で登録した商品が、みんなの辞書に載ります。登録するのは番号と商品名などだけで、あなたの家の在庫や置き場所は登録されません。薬は辞書に載りません。</p>
      </details>

      <button className="scan-btn dict-scan" onClick={() => setScanning(true)}>
        <span className="ic"><Ico h={iconSvg("camera", 30)} /></span><span><b>バーコードを読み取る</b><small>カメラをかざすだけ</small></span>
      </button>

      <div className="card dict-form">
        {note && <div className="dict-note">{note}</div>}
        <div className="seg">
          <button className={f.kind === "food" ? "on" : ""} onClick={() => { set({ kind: "food", cat: "other", unit: "個" }); setCatTouched(false); }}>食品</button>
          <button className={f.kind === "daily" ? "on" : ""} onClick={() => { set({ kind: "daily", cat: guessDailyCat(f.name) ?? "d_other", unit: "個" }); setCatTouched(false); }}>日用品</button>
        </div>
        <div className="f"><label>バーコードの番号</label>
          <input inputMode="numeric" value={f.code} placeholder="読み取ると自動で入ります"
            onChange={(e) => set({ code: e.target.value.replace(/[^0-9]/g, "") })}
            onBlur={() => { if (validCode(f.code) && !f.name) load(f.code); }} /></div>
        <div className="f"><label>商品名(メーカー 商品名 容量)</label>
          <input ref={nameRef} value={f.name} placeholder="例:サントリー 天然水 550ml" onChange={(e) => onName(e.target.value)} /></div>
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
          {f.kind === "food" && (
            <label className="pill-select"><span>保存:{S[f.store]}</span>
              <select value={f.store} onChange={(e) => set({ store: e.target.value as Store })}>
                {STORES.map((s) => <option key={s} value={s}>{S[s]}</option>)}
              </select></label>
          )}
        </div>
        <button className="save" disabled={busy} onClick={save}>{busy ? "…" : "登録する"}</button>
      </div>

      {mine.length > 0 && (
        <div className="dict-list">
          <h3>登録した商品</h3>
          {mine.slice(0, 50).map((b) => (
            <div key={b.code} className="dict-item">
              <button className="dict-edit" onClick={() => { load(b.code); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                <b>{b.name}</b><small>{b.code}・{b.kind === "daily" ? "日用品" : "食品"}</small>
              </button>
              <button className={"dict-del" + (delCode === b.code ? " on" : "")} onClick={() => remove(b.code)}>
                {delCode === b.code ? "もう一度で消す" : "消す"}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className={"toast" + (msg ? " show" : "")}>{msg}</div>

      {scanning && (
        <Scanner onClose={() => setScanning(false)} onResult={(code) => { setScanning(false); load(code); }} />
      )}
    </div>
  );
}
