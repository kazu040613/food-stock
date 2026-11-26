"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { addDays, emojiOf, esc, freezeDays, isUrgent, lookupFood, md, S, SI } from "@/lib/logic";
import type { Barcode, Household, Item, ItemDraft, Member } from "@/lib/types";
import AddTab, { type ScanResult } from "./AddTab";
import StockTab from "./StockTab";
import RecipeTab from "./RecipeTab";
import DetailSheet from "./DetailSheet";
import SettingsSheet from "./SettingsSheet";
import Scanner from "./Scanner";

type Tab = "add" | "stock" | "recipe";
type Step = { kind: "insert"; id: string } | { kind: "delete"; item: Item } | { kind: "update"; before: Item };
type Undo = Step | Step[];
type Toast = { html: string; undo?: Undo; key: number };

export default function Main({ session, householdId, onLeft }: {
  session: Session; householdId: string; onLeft: () => void;
}) {
  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [barcodes, setBarcodes] = useState<Barcode[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [tab, setTab] = useState<Tab>("add");
  const [stockPlace, setStockPlace] = useState<string>("all");
  const [detail, setDetail] = useState<Item | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [settings, setSettings] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((html: string, undo?: Undo) => {
    setToast({ html, undo, key: Date.now() });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), undo ? 5000 : 3200);
  }, []);
  const fail = useCallback((e: { message: string } | null) => {
    if (e) showToast("⚠️ 保存できませんでした。通信状況を確認してください<br><small>" + esc(e.message) + "</small>");
  }, [showToast]);

  /* ---------- 読み込み ---------- */
  const loadAll = useCallback(async () => {
    const [h, m, it, bc] = await Promise.all([
      supabase.from("households").select("id,name,invite_code,categories").eq("id", householdId).single(),
      supabase.from("household_members").select("user_id,display_name,role").eq("household_id", householdId),
      supabase.from("items").select("*").eq("household_id", householdId),
      supabase.from("barcodes").select("*").eq("household_id", householdId),
    ]);
    const e = h.error || m.error || it.error || bc.error;
    if (e) { setLoadErr(e.message); setLoading(false); return; }
    setHousehold(h.data as Household);
    setMembers((m.data ?? []) as Member[]);
    setItems((it.data ?? []) as Item[]);
    setBarcodes((bc.data ?? []) as Barcode[]);
    setLoading(false);
  }, [householdId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // アプリに戻ってきたら最新を取り直す(スマホでバックグラウンドから復帰したとき用)
  useEffect(() => {
    const onVis = () => { if (document.visibilityState === "visible") loadAll(); };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [loadAll]);

  /* ---------- リアルタイム同期 ---------- */
  useEffect(() => {
    const filter = `household_id=eq.${householdId}`;
    const ch = supabase
      .channel("hh-" + householdId)
      .on("postgres_changes", { event: "*", schema: "public", table: "items", filter }, (p) => {
        if (p.eventType === "DELETE") {
          const id = (p.old as Item).id;
          setItems((xs) => xs.filter((x) => x.id !== id));
        } else {
          const row = p.new as Item;
          setItems((xs) => (xs.some((x) => x.id === row.id) ? xs.map((x) => (x.id === row.id ? row : x)) : [...xs, row]));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "barcodes", filter }, (p) => {
        if (p.eventType === "DELETE") return;
        const row = p.new as Barcode;
        setBarcodes((xs) => [...xs.filter((x) => x.code !== row.code), row]);
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "households", filter: `id=eq.${householdId}` }, (p) => {
        setHousehold((h) => (h ? { ...h, ...(p.new as Household) } : h));
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [householdId]);

  // 詳細シートを開いている食品が更新されたら追従
  useEffect(() => {
    if (detail) setDetail(items.find((i) => i.id === detail.id) ?? null);
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- 操作 ---------- */
  /** 登録・更新。新規は複数件まとめて登録できる(一部だけ冷凍で2件に分けるとき) */
  const saveItem = async (drafts: ItemDraft[], editingId?: string) => {
    const draft = drafts[0];
    if (editingId) {
      const before = items.find((i) => i.id === editingId)!;
      const next = { ...before, ...draft };
      setItems((xs) => xs.map((x) => (x.id === editingId ? next : x)));
      const { error } = await supabase.from("items").update(draft).eq("id", editingId);
      if (error) { setItems((xs) => xs.map((x) => (x.id === editingId ? before : x))); fail(error); return; }
      showToast(`「${esc(draft.name)}」を更新しました`, { kind: "update", before });
    } else {
      const now = new Date().toISOString();
      const rows: Item[] = drafts.map((d) => ({ ...d, id: crypto.randomUUID(), household_id: householdId, created_at: now }));
      const ids = rows.map((r) => r.id);
      setItems((xs) => [...xs, ...rows]);
      setRecent((r) => [...ids, ...r].slice(0, 3));
      const { error } = await supabase.from("items").insert(rows.map(({ created_at, ...r }) => r)); // eslint-disable-line @typescript-eslint/no-unused-vars
      if (error) { setItems((xs) => xs.filter((x) => !ids.includes(x.id))); fail(error); return; }
      const emoji = esc(emojiOf(rows[0], household?.categories ?? []));
      const msg = rows.length > 1
        ? `${emoji} ${esc(draft.name)} を登録しました<br>❄️ 冷凍${rows[0].qty}${esc(draft.unit)}・${SI[rows[1].store]} ${S[rows[1].store]}${rows[1].qty}${esc(draft.unit)}`
        : `${emoji} ${esc(draft.name)} を登録しました${draft.frozen_at ? "(冷凍)" : ""}`;
      showToast(msg, ids.map((id) => ({ kind: "insert" as const, id })));
    }
    if (draft.code) {
      const base = drafts.find((d) => !d.frozen_at) ?? draft;
      const bc: Barcode = { household_id: householdId, code: draft.code, name: draft.name, cat: draft.cat,
        store: base.store, type: draft.type, unit: draft.unit, est: draft.est };
      setBarcodes((xs) => [...xs.filter((x) => x.code !== bc.code), bc]);
      await supabase.from("barcodes").upsert(bc);
    }
  };

  const removeItem = async (it: Item, msg: string) => {
    setItems((xs) => xs.filter((x) => x.id !== it.id));
    setDetail(null);
    const { error } = await supabase.from("items").delete().eq("id", it.id);
    if (error) { setItems((xs) => [...xs, it]); fail(error); return; }
    showToast(`${esc(emojiOf(it, household?.categories ?? []))} ${esc(it.name)} を${msg}`, { kind: "delete", item: it });
  };

  const patchItem = async (it: Item, patch: Partial<Item>, msg?: string) => {
    const next = { ...it, ...patch };
    setItems((xs) => xs.map((x) => (x.id === it.id ? next : x)));
    const { error } = await supabase.from("items").update(patch).eq("id", it.id);
    if (error) { setItems((xs) => xs.map((x) => (x.id === it.id ? it : x))); fail(error); return; }
    if (msg) showToast(msg, { kind: "update", before: it });
  };

  const undo = async (u: Undo) => {
    setToast(null);
    for (const step of Array.isArray(u) ? u : [u]) {
      if (step.kind === "insert") {
        setItems((xs) => xs.filter((x) => x.id !== step.id));
        fail((await supabase.from("items").delete().eq("id", step.id)).error);
      } else if (step.kind === "delete") {
        setItems((xs) => [...xs, step.item]);
        fail((await supabase.from("items").insert(step.item)).error);
      } else {
        const { id, household_id, created_at, ...rest } = step.before; // eslint-disable-line @typescript-eslint/no-unused-vars
        setItems((xs) => xs.map((x) => (x.id === id ? step.before : x)));
        fail((await supabase.from("items").update(rest).eq("id", id)).error);
      }
    }
  };

  /** 冷凍した(n個だけ冷凍するときは、元の食品から分ける) */
  const freezeItem = async (it: Item, n: number) => {
    const days = freezeDays(it.name) || 30;
    const frozen = { store: "freezer" as const, frozen_at: addDays(0), frozen_days: days, thawed_at: null, opened: false, opened_at: null };
    const emoji = esc(emojiOf(it, household?.categories ?? []));
    if (n >= it.qty) {
      patchItem(it, frozen, `${emoji} ${esc(it.name)} を冷凍しました<br>❄️ ${md(addDays(days))}ごろまでが目安`);
      return;
    }
    // 一部だけ冷凍:元の数を減らして、冷凍分を新しく登録
    const rest = it.qty - n;
    const row: Item = { ...it, ...frozen, id: crypto.randomUUID(), qty: n, created_at: new Date().toISOString() };
    setItems((xs) => [...xs.map((x) => (x.id === it.id ? { ...x, qty: rest } : x)), row]);
    const [a, b] = await Promise.all([
      supabase.from("items").update({ qty: rest }).eq("id", it.id),
      supabase.from("items").insert((({ created_at, ...r }) => r)(row)), // eslint-disable-line @typescript-eslint/no-unused-vars
    ]);
    if (a.error || b.error) { loadAll(); fail(a.error || b.error); return; }
    showToast(`${emoji} ${esc(it.name)} を${n}${esc(it.unit)}冷凍しました<br>残り${rest}${esc(it.unit)}は${S[it.store]}のまま`,
      [{ kind: "insert", id: row.id }, { kind: "update", before: it }]);
  };

  const thawItem = (it: Item) =>
    patchItem(it, { thawed_at: addDays(0), store: "fridge" },
      `${esc(emojiOf(it, household?.categories ?? []))} ${esc(it.name)} を解凍しました<br>🧊 冷蔵で、明日までに使い切ってね`);

  const openItem = (it: Item) => {
    const f = lookupFood(it.name);
    const moveTo = f?.ost && f.ost !== it.store ? f.ost : null;
    patchItem(it, { opened: true, opened_at: addDays(0), ...(moveTo ? { store: moveTo } : {}) },
      moveTo ? `${SI[moveTo]} ${S[moveTo]}に移してね` : "開封済みにしました");
  };

  const consumeOne = (it: Item) => {
    if (it.qty <= 1) { removeItem(it, "使い切りました 🎉"); return; }
    const n = it.qty - 1;
    patchItem(it, { qty: n }, `${esc(emojiOf(it, household?.categories ?? []))} ${esc(it.name)} を1つ使いました(残り${n}${esc(it.unit)})`);
  };

  const startEdit = (it: Item) => { setDetail(null); setEditing(it); setTab("add"); window.scrollTo({ top: 0 }); };
  const goTab = (t: Tab, place?: string) => { if (place) setStockPlace(place); setTab(t); window.scrollTo({ top: 0 }); };

  /* ---------- 画面 ---------- */
  if (loading) return <div className="center"><div className="logo" style={{ fontSize: 40 }}>🥫</div></div>;
  if (loadErr || !household) {
    return (
      <div className="center"><div className="card auth">
        <div className="logo">⚠️</div><h1>読み込めませんでした</h1>
        <p className="lead">{loadErr || "世帯が見つかりません"}<br />SQL の実行が済んでいるか確認してください。</p>
        <button className="save" onClick={() => location.reload()}>再読み込み</button>
      </div></div>
    );
  }
  const cats = household.categories;
  const urgent = items.filter(isUrgent);

  return (
    <>
      <div className="app">
        <header>
          <span style={{ fontSize: 22 }}>🥫</span>
          <h1>{household.name}のストック</h1>
          <span className="date">{md(addDays(0))}</span>
          <button className="head-btn" onClick={() => setSettings(true)} aria-label="設定">⚙️</button>
        </header>

        {tab === "add" && (
          <AddTab
            cats={cats} items={items} barcodes={barcodes} recent={recent}
            editing={editing} setEditing={setEditing} scan={scan}
            onScan={() => setScanning(true)} onSave={saveItem}
            onDelete={(it) => removeItem(it, "削除しました")}
            onDetail={setDetail} onGo={goTab} toast={showToast}
          />
        )}
        {tab === "stock" && (
          <StockTab cats={cats} items={items} place={stockPlace} setPlace={setStockPlace}
            onDetail={setDetail} onEditCats={() => setSettings(true)}
            onUseOne={consumeOne} onFinish={(it) => removeItem(it, "使い切りました 🎉")} />
        )}
        {tab === "recipe" && <RecipeTab items={items} />}
      </div>

      <nav className="tabbar">
        <button className={tab === "add" ? "on" : ""} onClick={() => goTab("add")}><span className="i">➕</span>登録</button>
        <button className={tab === "stock" ? "on" : ""} onClick={() => goTab("stock")}>
          <span className="i">🧺</span>ストック{urgent.length > 0 && <span className="b">{urgent.length}</span>}
        </button>
        <button className={tab === "recipe" ? "on" : ""} onClick={() => goTab("recipe")}><span className="i">🍳</span>レシピ</button>
      </nav>

      <DetailSheet
        item={detail} cats={cats} onClose={() => setDetail(null)}
        onQty={(it, n) => (n <= 0 ? removeItem(it, "使い切りました 🎉") : patchItem(it, { qty: n }))}
        onOpen={openItem} onDone={(it) => removeItem(it, "使い切りました 🎉")}
        onFreeze={freezeItem} onThaw={thawItem}
        onEdit={startEdit} onDelete={(it) => removeItem(it, "削除しました")}
      />

      {settings && (
        <SettingsSheet
          session={session} household={household} members={members}
          onClose={() => setSettings(false)}
          onHousehold={(h) => setHousehold(h)} onLeft={onLeft} toast={showToast}
        />
      )}

      {scanning && (
        <Scanner
          onClose={() => setScanning(false)}
          onResult={(code) => { setScanning(false); setTab("add"); setScan({ code, nonce: Date.now() }); }}
        />
      )}

      <div className={"toast" + (toast ? " show" : "")} key={toast?.key}>
        <span dangerouslySetInnerHTML={{ __html: toast?.html ?? "" }} />
        {toast?.undo && <button onClick={() => undo(toast.undo!)}>元に戻す</button>}
      </div>
    </>
  );
}
