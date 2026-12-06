"use client";
import { withIcons } from "@/lib/icons";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import { addDays, dueOf, dueStores, emojiOf, guessFoodCat, isDaily, MADE_NAME_RE, strongCat, recipeIcon, storeIcon, esc, fmtQty, sameThing, shopCat, freezeDays, isUrgent, lookupFood, md, normItem, qtyText, S, sameStock, SI, spareCount, type AnyRecipe } from "@/lib/logic";
import { guessDailyCat } from "@/lib/daily";
import type { Barcode, Household, HouseRecipe, Item, ItemDraft, Member, ShoppingItem, Store } from "@/lib/types";
import AddTab, { type ScanResult } from "./AddTab";
import { cacheDrop, lookupCode, lookupRetry, normCode } from "@/lib/dict";
import { fmtAt, isNetErr, isOnline, loadPending, loadSnap, saveSnap, setPending } from "@/lib/offline";
import StockTab from "./StockTab";
import RecipeTab from "./RecipeTab";
import ShopTab from "./ShopTab";
import DetailSheet from "./DetailSheet";
import SettingsSheet from "./SettingsSheet";
import Scanner from "./Scanner";
import CookSheet, { type CookChange } from "./CookSheet";
import CheckMode, { type CheckAction } from "./CheckMode";
import RecipeEditSheet, { type RecipeDraft } from "./RecipeEditSheet";
import DailyAddTab from "./DailyAddTab";
import DailyStockTab from "./DailyStockTab";
import DailySheet from "./DailySheet";
import PlacesSheet from "./PlacesSheet";
import type { Kind } from "@/lib/types";
import Ico from "./Ico";
import Spinner from "./Spinner";
import Tx from "./Tx";
import { iconSvg, SPIN_POOL } from "@/lib/icons";

type Tab = "add" | "stock" | "shop" | "recipe";
type Step = { kind: "insert"; id: string } | { kind: "delete"; item: Item } | { kind: "update"; before: Item };
type Undo = Step | Step[];
type Extra = { label: string; run: () => void };
type Toast = { html: string; undo?: Undo; extra?: Extra; key: number };

export default function Main({ session, householdId, onLeft }: {
  session: Session; householdId: string; onLeft: () => void;
}) {
  const [household, setHousehold] = useState<Household | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [barcodes, setBarcodes] = useState<Barcode[]>([]);
  const [recipes, setRecipes] = useState<HouseRecipe[]>([]);
  const [shopping, setShopping] = useState<ShoppingItem[]>([]);
  const [cooking, setCooking] = useState<AnyRecipe | null>(null);
  const [checking, setChecking] = useState<{ place: Store | "all" | null } | null>(null);
  const [recipeEdit, setRecipeEdit] = useState<{ open: boolean; r: HouseRecipe | null }>({ open: false, r: null });
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState("");
  const [offlineAt, setOfflineAt] = useState<string | null>(null);   // オフラインで表示中のデータの日時
  const [tab, setTab] = useState<Tab>("add");
  const [mode, setModeState] = useState<Kind>("food");
  useEffect(() => { try { if (localStorage.getItem("food-stock-mode") === "daily") setModeState("daily"); } catch {} }, []);
  const setMode = (m: Kind) => {
    setModeState(m); setEditing(null); setDetail(null); setScan(null);
    if (m === "daily" && tab === "recipe") setTab("add");
    try { localStorage.setItem("food-stock-mode", m); } catch {}
  };
  const [stockPlace, setStockPlace] = useState<string>("all");
  const [detail, setDetail] = useState<Item | null>(null);
  const [editing, setEditing] = useState<Item | null>(null);
  const [settings, setSettings] = useState(false);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [headIcon, setHeadIcon] = useState("can");
  // シンプルモード(このスマホだけ):機能を「登録・使った・買い物」に絞り、文字を大きく
  const [simple, setSimpleState] = useState(false);
  useEffect(() => { try { setSimpleState(localStorage.getItem("food-stock-simple") === "1"); } catch {} }, []);
  useEffect(() => { document.body.classList.toggle("simple", simple); }, [simple]);
  const setSimple = (v: boolean) => {
    setSimpleState(v);
    if (v && tab === "recipe") setTab("add");
    try { localStorage.setItem("food-stock-simple", v ? "1" : "0"); } catch {}
  };
  const [dailyFolder, setDailyFolder] = useState<string | null>(null); // 開いている置き場所
  const [addPreset, setAddPreset] = useState(""); // フォルダーから「ここに追加」したときの置き場所
  const [scanning, setScanning] = useState(false);
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [recent, setRecent] = useState<string[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((html: string, undo?: Undo, extra?: Extra) => {
    setToast({ html: withIcons(html, 20), undo, extra, key: Date.now() });
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), undo || extra ? 5500 : 3200);
  }, []);
  const fail = useCallback((e: { message: string } | null) => {
    if (!e) return;
    if (isNetErr(e.message)) showToast("📴 電波がないため保存できませんでした<br><small>電波が戻ってから、もう一度やってください</small>");
    else showToast("⚠️ 保存できませんでした。通信状況を確認してください<br><small>" + esc(e.message) + "</small>");
  }, [showToast]);

  /* ---------- 読み込み ---------- */
  const loadAll = useCallback(async () => {
    // 最後に保存しておいた内容を出す(電波がない・弱いとき)
    const showSnap = () => {
      const snap = loadSnap(householdId);
      if (!snap) return false;
      const pend = loadPending(householdId);
      setHousehold(snap.household); setMembers(snap.members); setItems(snap.items.map(normItem));
      setRecipes(snap.recipes); setBarcodes(snap.barcodes);
      setShopping(snap.shopping.map((r) => (r.id in pend ? { ...r, checked: pend[r.id] } : r)));
      setOfflineAt(snap.at); setLoading(false);
      return true;
    };
    if (!isOnline() && showSnap()) return;

    const fetchAll = Promise.all([
      supabase.from("households").select("id,name,invite_code,categories,check_intervals,check_log,places,created_at").eq("id", householdId).single(),
      supabase.from("household_members").select("user_id,display_name,role").eq("household_id", householdId),
      supabase.from("items").select("*").eq("household_id", householdId),
      supabase.from("barcodes").select("*").eq("household_id", householdId),
      supabase.from("household_recipes").select("*").eq("household_id", householdId).order("created_at"),
      supabase.from("shopping_items").select("*").eq("household_id", householdId).order("created_at"),
    ]);
    type R = Awaited<typeof fetchAll>;
    const apply = ([h, m, it, bc, rc, sh]: R) => {
      const e = h.error || m.error || it.error || bc.error || rc.error || sh.error;
      if (e) return e;
      setOfflineAt(null);
      setHousehold(h.data as Household);
      setMembers((m.data ?? []) as Member[]);
      setItems(((it.data ?? []) as Item[]).map(normItem));
      setRecipes((rc.data ?? []) as HouseRecipe[]);
      setShopping((sh.data ?? []) as ShoppingItem[]);
      setBarcodes((bc.data ?? []) as Barcode[]);
      setLoading(false);
      return null;
    };
    // 電波が弱くて6秒たっても返ってこなければ、保存しておいた内容を先に出す(届いたら差し替える)
    const first = await Promise.race([fetchAll, new Promise<null>((r) => setTimeout(() => r(null), 6000))]);
    if (first === null) {
      if (showSnap()) { fetchAll.then((r) => apply(r)).catch(() => {}); return; }
    }
    const e = apply(first ?? (await fetchAll));
    if (!e) return;
    if (isNetErr(e.message) && showSnap()) return;
    setLoadErr(e.message); setLoading(false);
  }, [householdId]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // 電波があるときの最新の内容を、このスマホに保存しておく(オフラインで見るため)
  useEffect(() => {
    if (loading || offlineAt || !household) return;
    const t = setTimeout(() => saveSnap(householdId, { household, members, items, barcodes, recipes, shopping }), 800);
    return () => clearTimeout(t);
  }, [loading, offlineAt, household, members, items, barcodes, recipes, shopping, householdId]);

  // オフライン中に付けた買い物リストのチェックを送る
  const flushPending = useCallback(async () => {
    const pend = loadPending(householdId);
    const ids = Object.keys(pend);
    if (!ids.length) return;
    for (const id of ids) {
      const { error } = await supabase.from("shopping_items").update({ checked: pend[id] }).eq("id", id);
      if (error && isNetErr(error.message)) return;   // まだつながらない
      delete pend[id];
      setPending(householdId, pend);
    }
  }, [householdId]);
  useEffect(() => {
    const on = async () => { await flushPending(); await loadAll(); };
    const off = () => setOfflineAt((v) => v ?? new Date().toISOString());
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    if (isOnline()) flushPending();
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, [flushPending, loadAll]);

  // 「期限の日」(お知らせで使う)がずれている・まだ無いものを直しておく
  const dueSynced = useRef(false);
  useEffect(() => {
    if (loading || dueSynced.current) return;
    dueSynced.current = true;
    items.filter((i) => (i.due ?? null) !== dueOf(i))
      .forEach((i) => { supabase.from("items").update({ due: dueOf(i) }).eq("id", i.id).then(() => {}); });
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  // カテゴリ「その他」の食品を、名前から自動で分け直す(1回だけ。飲み物カテゴリ追加に合わせて「お菓子」の飲み物も移す)
  const recatDone = useRef(false);
  useEffect(() => {
    if (loading || recatDone.current || !household) return;
    recatDone.current = true;
    const key = "food-stock-recat-v5-" + householdId; // v5:キッチン用品を分ける // v4(ブランド名追加)・v3:お菓子の「チーズ」「塩味」などを素材と取り違えていたものを直す
    try { if (localStorage.getItem(key)) return; } catch { return; }
    const has = (id: string) => household.categories.some((c) => c.id === id);
    const next = (name: string, unit: string, cat: string) => {
      const g = guessFoodCat(name, unit);
      if (!g || g === cat || !has(g)) return null;
      if (cat === "other" || (cat === "snack" && g === "drink")) return g;
      // ルー・〇〇の素・ソース・レトルト:前の分け方で加工品・野菜などに入っていたものを直す
      if ((g === "season" || g === "processed") && MADE_NAME_RE.test(name.normalize("NFKC")) && ["processed", "season", "veg", "meat"].includes(cat)) return g;
      // お菓子・飲み物など名前ではっきり決まるのに、素材(チーズ・塩など)のカテゴリに入っているもの
      const sc = strongCat(name.normalize("NFKC"));
      if (sc && sc === g && ["dairy", "season", "veg", "meat", "processed", "staple"].includes(cat)) return g;
      return null;
    };
    const its = [
      ...items.filter((i) => !isDaily(i)).map((i) => ({ i, g: next(i.name, i.unit, i.cat) })),
      // 日用品:「その他」に入っているもの・「電池・消耗品」に入っていた台所用品を名前から分け直す
      ...items.filter((i) => isDaily(i) && i.cat === "d_other").map((i) => ({ i, g: guessDailyCat(i.name) })),
      ...items.filter((i) => isDaily(i) && i.cat === "d_supply" && guessDailyCat(i.name) === "d_kitchen").map((i) => ({ i, g: "d_kitchen" })),
    ].filter((x) => x.g);
    const bcs = barcodes.filter((b) => (b.kind ?? "food") === "food").map((b) => ({ b, g: next(b.name, b.unit, b.cat) })).filter((x) => x.g);
    (async () => {
      for (const { i, g } of its) await supabase.from("items").update({ cat: g }).eq("id", i.id);
      for (const { b, g } of bcs) await supabase.from("barcodes").update({ cat: g }).eq("household_id", householdId).eq("code", b.code);
      try { localStorage.setItem(key, "1"); } catch {}
      if (its.length) {
        setItems((xs) => xs.map((x) => { const h = its.find((y) => y.i.id === x.id); return h ? { ...x, cat: h.g! } : x; }));
        showToast(`🏷️ ${its.length}品のカテゴリを、名前から自動で分け直しました`);
      }
      if (bcs.length) setBarcodes((xs) => xs.map((x) => { const h = bcs.find((y) => y.b.code === x.code); return h ? { ...x, cat: h.g! } : x; }));
    })();
  }, [loading, household]); // eslint-disable-line react-hooks/exhaustive-deps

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
          const row = normItem(p.new as Item);
          setItems((xs) => (xs.some((x) => x.id === row.id) ? xs.map((x) => (x.id === row.id ? row : x)) : [...xs, row]));
        }
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "barcodes", filter }, (p) => {
        if (p.eventType === "DELETE") return;
        const row = p.new as Barcode;
        setBarcodes((xs) => [...xs.filter((x) => x.code !== row.code), row]);
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "shopping_items", filter }, (p) => {
        if (p.eventType === "DELETE") { const id = (p.old as ShoppingItem).id; setShopping((xs) => xs.filter((x) => x.id !== id)); return; }
        const row = p.new as ShoppingItem;
        setShopping((xs) => (xs.some((x) => x.id === row.id) ? xs.map((x) => (x.id === row.id ? row : x)) : [...xs, row]));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "household_recipes", filter }, (p) => {
        if (p.eventType === "DELETE") { const id = (p.old as HouseRecipe).id; setRecipes((xs) => xs.filter((x) => x.id !== id)); return; }
        const row = p.new as HouseRecipe;
        setRecipes((xs) => (xs.some((x) => x.id === row.id) ? xs.map((x) => (x.id === row.id ? row : x)) : [...xs, row]));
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
      const merged = { ...before, ...draft };
      const next = { ...merged, due: dueOf(merged) };
      setItems((xs) => xs.map((x) => (x.id === editingId ? next : x)));
      const { error } = await supabase.from("items").update({ ...draft, due: next.due }).eq("id", editingId);
      if (error) { setItems((xs) => xs.map((x) => (x.id === editingId ? before : x))); fail(error); return; }
      showToast(`「${esc(draft.name)}」を更新しました`, { kind: "update", before });
    } else {
      const now = new Date().toISOString();
      const rows: Item[] = drafts.map((d) => {
        const r: Item = { ...d, id: crypto.randomUUID(), household_id: householdId, created_at: now };
        return { ...r, due: dueOf(r) };
      });
      const ids = rows.map((r) => r.id);
      setItems((xs) => [...xs, ...rows]);
      setRecent((r) => [...ids, ...r].slice(0, 3));
      const { error } = await supabase.from("items").insert(rows.map(({ created_at, ...r }) => r)); // eslint-disable-line @typescript-eslint/no-unused-vars
      if (error) { setItems((xs) => xs.filter((x) => !ids.includes(x.id))); fail(error); return; }
      const emoji = emojiOf(rows[0], household?.categories ?? []);
      const msg = rows.length > 1
        ? `${emoji} ${esc(draft.name)} を登録しました<br>❄️ 冷凍${rows[0].qty}${esc(draft.unit)}・${storeIcon(rows[1].store)} ${S[rows[1].store]}${rows[1].qty}${esc(draft.unit)}`
        : `${emoji} ${esc(draft.name)} を登録しました${draft.frozen_at ? "(冷凍)" : ""}`;
      // 買い足したので、同じ食品の「そろそろなくなる」の印を外す
      const lows = sameStock(items.filter((x) => (x.kind ?? "food") === (draft.kind ?? "food")), draft.name).filter((x) => x.low_at);
      if (lows.length) {
        setItems((xs) => xs.map((x) => (lows.some((l) => l.id === x.id) ? { ...x, low_at: null } : x)));
        await supabase.from("items").update({ low_at: null }).in("id", lows.map((l) => l.id));
        removeLowRows(lows.map((l) => l.id));
      }
      showToast(msg + (lows.length ? "<br>🛒 残りわずかの印を外しました" : ""),
        [...ids.map((id) => ({ kind: "insert" as const, id })), ...lows.map((l) => ({ kind: "update" as const, before: l }))]);
    }
    if (draft.code) {
      const base = drafts.find((d) => !d.frozen_at) ?? draft;
      const bc: Barcode = { household_id: householdId, code: draft.code, name: draft.name, cat: draft.cat,
        store: base.store, type: draft.type, unit: draft.unit, est: draft.est, kind: draft.kind ?? "food", place: draft.place ?? null,
        pack_size: draft.pack_size ?? null, pack_unit: draft.pack_unit ?? null, low_qty: draft.low_qty ?? null };
      await rememberBarcode(bc);
    }
  };

  /** バーコードと商品を覚える(次に読み取ったとき自動で出す)。失敗したら知らせる */
  const rememberBarcode = async (bc: Barcode) => {
    setBarcodes((xs) => [...xs.filter((x) => x.code !== bc.code), bc]);
    cacheDrop(bc.code); // わが家で登録した名前を優先する
    const { error } = await supabase.from("barcodes").upsert(bc);
    if (error) showToast("⚠️ バーコードを覚えられませんでした。もう一度読み取って登録してください");
  };

  const removeItem = async (it: Item, msg: string) => {
    setItems((xs) => xs.filter((x) => x.id !== it.id));
    setDetail(null);
    const { error } = await supabase.from("items").delete().eq("id", it.id);
    if (error) { setItems((xs) => [...xs, it]); fail(error); return; }
    const inList = shopping.some((r) => !r.checked && sameThing(r.name, it.name));
    showToast(`${emojiOf(it, household?.categories ?? [])} ${esc(it.name)} を${msg}`, { kind: "delete", item: it },
      msg.startsWith("使い切り") && !inList ? { label: "🛒 買い物リストへ", run: () => addShopping(it.name, { source: "used", cat: it.cat }) } : undefined);
  };

  /* ---------- 買い物リスト ---------- */
  const addShopping = async (name: string, o: { note?: string; source?: ShoppingItem["source"]; source_note?: string; item_id?: string | null; cat?: string; silent?: boolean } = {}) => {
    const v = name.trim();
    if (!v) return;
    if (shopping.some((r) => !r.checked && sameThing(r.name, v))) { if (!o.silent) showToast(`「${esc(v)}」はもう買い物リストにあります`); return; }
    const row: ShoppingItem = {
      id: crypto.randomUUID(), household_id: householdId, name: v, cat: shopCat(v, o.cat ?? "other"), note: o.note ?? "",
      checked: false, source: o.source ?? "manual", source_note: o.source_note ?? "", item_id: o.item_id ?? null, created_at: new Date().toISOString(),
    };
    setShopping((xs) => [...xs, row]);
    const { error } = await supabase.from("shopping_items").insert(row);
    if (error) { setShopping((xs) => xs.filter((x) => x.id !== row.id)); fail(error); return; }
    if (!o.silent) showToast(`🛒 ${esc(v)} を買い物リストに入れました`);
  };
  const toggleShop = async (r: ShoppingItem) => {
    setShopping((xs) => xs.map((x) => (x.id === r.id ? { ...x, checked: !r.checked } : x)));
    // 電波がなくても、チェックだけは覚えておいて、つながったら送る
    const queue = () => {
      setPending(householdId, { ...loadPending(householdId), [r.id]: !r.checked });
      saveSnap(householdId, { household: household!, members, items, barcodes, recipes,
        shopping: shopping.map((x) => (x.id === r.id ? { ...x, checked: !r.checked } : x)) });
    };
    if (!isOnline()) { queue(); return; }
    const { error } = await supabase.from("shopping_items").update({ checked: !r.checked }).eq("id", r.id);
    if (error && isNetErr(error.message)) { queue(); setOfflineAt((v) => v ?? new Date().toISOString()); return; }
    fail(error);
  };
  const deleteShop = async (r: ShoppingItem) => {
    setShopping((xs) => xs.filter((x) => x.id !== r.id));
    fail((await supabase.from("shopping_items").delete().eq("id", r.id)).error);
  };
  const clearChecked = async () => {
    const ids = shopping.filter((r) => r.checked).map((r) => r.id);
    if (!ids.length) return;
    setShopping((xs) => xs.filter((x) => !ids.includes(x.id)));
    fail((await supabase.from("shopping_items").delete().in("id", ids)).error);
    showToast(`カゴに入れた${ids.length}品を片付けました`);
  };
  /** 「残りわずか」が外れた食品の行を消す(まだカゴに入れていないもの) */
  const removeLowRows = async (itemIds: string[]) => {
    const ids = shopping.filter((r) => r.source === "low" && r.item_id && itemIds.includes(r.item_id) && !r.checked).map((r) => r.id);
    if (!ids.length) return;
    setShopping((xs) => xs.filter((x) => !ids.includes(x.id)));
    await supabase.from("shopping_items").delete().in("id", ids);
  };

  /** 数が減って「残り◯」以下になったら、自動で残りわずか+買い物リストへ */
  const autoLow = (it: Item, qty: number) => {
    if (it.low_qty == null || it.low_at || qty <= 0 || qty > it.low_qty) return false;
    addShopping(it.name, { source: "low", item_id: it.id, cat: it.cat, silent: true });
    return true;
  };
  const patchItem = async (it: Item, patch: Partial<Item>, msg?: string) => {
    if (patch.qty !== undefined && patch.qty < it.qty && autoLow(it, patch.qty)) {
      patch = { ...patch, low_at: addDays(0) };
      msg = (msg ? msg + "<br>" : `${emojiOf(it, household?.categories ?? [])} ${esc(it.name)} 残り${fmtQty(patch.qty!)}${esc(it.unit)}<br>`)
        + `🛒 残り${fmtQty(it.low_qty!)}${esc(it.unit)}以下になったので、買い物リストに入れました`;
    }
    const merged = { ...it, ...patch };
    const next = { ...merged, due: dueOf(merged) };
    setItems((xs) => xs.map((x) => (x.id === it.id ? next : x)));
    const { data, error } = await supabase.from("items").update({ ...patch, due: next.due }).eq("id", it.id).select("id,qty");
    // 1件も変わらなかったとき(エラーなしで保存されないケース)も失敗として扱う
    const err = error ?? (!data?.length ? { message: "サーバーに保存されませんでした(対象が見つからない)" } : null);
    if (err) { setItems((xs) => xs.map((x) => (x.id === it.id ? it : x))); fail(err); loadAll(); return; }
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
        fail((await supabase.from("items").insert({ ...step.item, due: dueOf(step.item) })).error);
      } else {
        const { id, household_id, created_at, ...rest } = step.before; // eslint-disable-line @typescript-eslint/no-unused-vars
        setItems((xs) => xs.map((x) => (x.id === id ? step.before : x)));
        fail((await supabase.from("items").update({ ...rest, due: dueOf(step.before) }).eq("id", id)).error);
      }
    }
  };

  /** 冷凍した(n個だけ冷凍するときは、元の食品から分ける) */
  /* ---------- 残りわずか・買いすぎ防止 ---------- */
  const toggleLow = (it: Item) => {
    const e = emojiOf(it, household?.categories ?? []);
    if (it.low_at) {
      patchItem(it, { low_at: null }, `${e} ${esc(it.name)} の「残りわずか」を外しました`);
      removeLowRows([it.id]);
      return;
    }
    const sp = spareCount(it);
    patchItem(it, { low_at: addDays(0) }, sp > 0
      ? `${e} ${esc(it.name)} を「残りわずか」にしました<br>📦 予備が${sp}${esc(it.unit)}あるので、まだ買わなくて大丈夫`
      : `${e} ${esc(it.name)} を「残りわずか」にして、買い物リストに入れました 🛒`);
    addShopping(it.name, { source: "low", item_id: it.id, cat: it.cat, silent: true });
  };
  /** 「残り◯で買い物リストへ」を変える。もう下回っていれば、その場で残りわずかにする */
  const setLowQty = (it: Item, n: number | null) => {
    const now = n != null && !it.low_at && it.qty <= n;
    patchItem(it, { low_qty: n, ...(now ? { low_at: addDays(0) } : {}) },
      n == null ? `${esc(it.name)} の自動の買い物リスト入りをやめました`
        : `残り${fmtQty(n)}${esc(it.unit)}になったら、${esc(it.name)} を買い物リストに入れます` + (now ? "<br>🛒 もう下回っているので、今入れました" : ""));
    if (now) addShopping(it.name, { source: "low", item_id: it.id, cat: it.cat, silent: true });
  };
  /** 登録の代わりに、今あるものに足す */
  const addToExisting = (it: Item, n: number, code?: string | null) => {
    // バーコードを読み取ってから「これに＋」したときも、そのバーコードを覚える
    if (code && householdId) {
      void rememberBarcode({ household_id: householdId, code, name: it.name, cat: it.cat, store: it.store, type: it.type, unit: it.unit,
        est: it.est, kind: isDaily(it) ? "daily" : "food", place: it.place ?? null,
        pack_size: it.pack_size ?? null, pack_unit: it.pack_unit ?? null, low_qty: it.low_qty ?? null });
    }
    const next = { ...it, qty: Math.round((it.qty + n) * 100) / 100, low_at: null };
    if (it.low_at) removeLowRows([it.id]);
    patchItem(it, { qty: next.qty, low_at: null },
      `${emojiOf(it, household?.categories ?? [])} ${esc(it.name)} に＋${fmtQty(n)}しました(${esc(qtyText(next))})`);
  };

  /* ---------- ストック確認 ---------- */
  const checkAction = async (it: Item, a: CheckAction) => {
    const today = addDays(0);
    if (a === "gone") {
      setItems((xs) => xs.filter((x) => x.id !== it.id));
      fail((await supabase.from("items").delete().eq("id", it.id)).error);
      return;
    }
    const patch: Partial<Item> = { checked_at: today };
    if (a === "one") patch.qty = Math.round((it.qty - 1) * 100) / 100;
    if (a === "half") patch.qty = Math.round((it.qty - 0.5) * 100) / 100;
    if (a === "low") { patch.low_at = today; addShopping(it.name, { source: "low", item_id: it.id, cat: it.cat, silent: true }); }
    if (patch.qty !== undefined && patch.qty > 0 && !patch.low_at && autoLow(it, patch.qty)) patch.low_at = today;
    if (a === "freeze") Object.assign(patch, { store: "freezer", frozen_at: today, frozen_days: freezeDays(it.name) || 30, thawed_at: null, opened: false, opened_at: null });
    if (patch.qty !== undefined && patch.qty <= 0) { checkAction(it, "gone"); return; }
    patch.due = dueOf({ ...it, ...patch });
    setItems((xs) => xs.map((x) => (x.id === it.id ? { ...x, ...patch } : x)));
    const r = await supabase.from("items").update(patch).eq("id", it.id).select("id");
    const err = r.error ?? (!r.data?.length ? { message: "サーバーに保存されませんでした(対象が見つからない)" } : null);
    if (err) { fail(err); loadAll(); }
  };
  const checkUndo = async (before: Item, a: CheckAction) => {
    const gone = a === "gone" || (a !== "keep" && a !== "freeze" && a !== "low" && before.qty - (a === "half" ? 0.5 : 1) <= 0);
    if (gone) {
      setItems((xs) => [...xs, before]);
      fail((await supabase.from("items").insert({ ...before, due: dueOf(before) })).error);
    } else {
      const { id, household_id, created_at, ...rest } = before; // eslint-disable-line @typescript-eslint/no-unused-vars
      setItems((xs) => xs.map((x) => (x.id === id ? before : x)));
      fail((await supabase.from("items").update({ ...rest, checked_at: before.checked_at ?? null, low_at: before.low_at ?? null, due: dueOf(before) }).eq("id", id)).error);
    }
  };
  const checkFinish = async (places: Store[]) => {
    if (!household || !places.length) return;
    const today = addDays(0);
    const log = { ...(household.check_log ?? {}) };
    places.forEach((p) => { log[p] = today; });
    setHousehold({ ...household, check_log: log });
    fail((await supabase.from("households").update({ check_log: log }).eq("id", household.id)).error);
  };

  const freezeItem = async (it: Item, n: number, at = addDays(0), days0?: number) => {
    const days = days0 || freezeDays(it.name) || 30;
    const frozen = { store: "freezer" as const, frozen_at: at, frozen_days: days, thawed_at: null, opened: false, opened_at: null };
    const emoji = emojiOf(it, household?.categories ?? []);
    if (n >= it.qty) {
      patchItem(it, frozen, `${emoji} ${esc(it.name)} を冷凍しました<br>❄️ ${md(addDays(days, at))}ごろまでが目安`);
      return;
    }
    // 一部だけ冷凍:元の数を減らして、冷凍分を新しく登録
    const rest = it.qty - n;
    const row0: Item = { ...it, ...frozen, id: crypto.randomUUID(), qty: n, created_at: new Date().toISOString() };
    const row: Item = { ...row0, due: dueOf(row0) };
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
      `${emojiOf(it, household?.categories ?? [])} ${esc(it.name)} を解凍しました<br>🧊 冷蔵で、明日までに使い切ってね`);

  const openItem = (it: Item) => {
    const f = lookupFood(it.name);
    const moveTo = f?.ost && f.ost !== it.store ? f.ost : null;
    patchItem(it, { opened: true, opened_at: addDays(0), ...(moveTo ? { store: moveTo } : {}) },
      moveTo ? `${storeIcon(moveTo)} ${S[moveTo]}に移してね` : "開封済みにしました");
  };

  const consume = (it: Item, amount: number) => {
    const n = Math.round((it.qty - amount) * 100) / 100;
    if (n <= 0) { removeItem(it, "使い切りました 🎉"); return; }
    patchItem(it, { qty: n },
      `${emojiOf(it, household?.categories ?? [])} ${esc(it.name)} を${amount === 0.5 ? "半分" : "1つ"}使いました(残り${fmtQty(n)}${esc(it.unit)})`);
  };
  const consumeOne = (it: Item) => consume(it, 1);

  /** 「作った!」:まとめて減らす */
  const applyCook = async (r: AnyRecipe, changes: CookChange[], amounts: Record<string, string> = {}) => {
    setCooking(null);
    // 作った記録(分量のメモ)を残す。次に同じ料理を作るとき前回の分量が出る
    supabase.from("cook_logs").insert({ household_id: householdId, recipe: r.n, amounts }).then(() => {});
    const steps: Step[] = [];
    const del: string[] = [];
    const ups: { id: string; qty: number; low: boolean }[] = [];
    const today = addDays(0);
    for (const { item, action, low } of changes) {
      const used = action === "all" ? item.qty : action === "half" ? 0.5 : action === "one" ? 1 : 0;
      const n = Math.round((item.qty - used) * 100) / 100;
      if (n <= 0) { del.push(item.id); steps.push({ kind: "delete", item }); }
      else { ups.push({ id: item.id, qty: n, low: Boolean(low) || (item.low_qty != null && !item.low_at && n <= item.low_qty) }); steps.push({ kind: "update", before: item }); }
    }
    setItems((xs) => xs.filter((x) => !del.includes(x.id)).map((x) => {
      const u = ups.find((y) => y.id === x.id);
      return u ? { ...x, qty: u.qty, ...(u.low ? { low_at: today } : {}) } : x;
    }));
    ups.filter((u) => u.low).forEach((u) => {
      const it = items.find((x) => x.id === u.id);
      if (it) addShopping(it.name, { source: "low", item_id: it.id, cat: it.cat, silent: true });
    });
    const res = await Promise.all([
      ...(del.length ? [supabase.from("items").delete().in("id", del)] : []),
      ...ups.map((u) => supabase.from("items").update({ qty: u.qty, ...(u.low ? { low_at: today } : {}) }).eq("id", u.id).select("id")),
    ]);
    const err = res.find((x) => x.error)?.error
      ?? (res.some((x) => Array.isArray(x.data) && x.data.length === 0) ? { message: "サーバーに保存されませんでした(対象が見つからない)" } : null);
    if (err) { loadAll(); fail(err); return; }
    showToast(`${recipeIcon(r, 22)} ${esc(r.n)}を作りました!` + (changes.length ? `<br>${changes.length}品のストックを更新` : "") + (Object.keys(amounts).length ? "<br>✏️ 分量をメモしました" : ""), steps.length ? steps : undefined);
  };

  const saveRecipe = async (d: RecipeDraft, id?: string) => {
    setRecipeEdit({ open: false, r: null });
    if (id) {
      setRecipes((xs) => xs.map((x) => (x.id === id ? { ...x, ...d } : x)));
      fail((await supabase.from("household_recipes").update(d).eq("id", id)).error);
      showToast(`${esc(d.emoji)} ${esc(d.name)} を保存しました`);
    } else {
      const row: HouseRecipe = { ...d, id: crypto.randomUUID(), household_id: householdId, created_at: new Date().toISOString() };
      setRecipes((xs) => [...xs, row]);
      const { error } = await supabase.from("household_recipes").insert({ ...d, id: row.id, household_id: householdId });
      if (error) { setRecipes((xs) => xs.filter((x) => x.id !== row.id)); fail(error); return; }
      showToast(`${esc(d.emoji)} ${esc(d.name)} をわが家のレシピに追加しました`);
    }
  };
  const deleteRecipe = async (r: HouseRecipe) => {
    setRecipeEdit({ open: false, r: null });
    setRecipes((xs) => xs.filter((x) => x.id !== r.id));
    const { error } = await supabase.from("household_recipes").delete().eq("id", r.id);
    if (error) { setRecipes((xs) => [...xs, r]); fail(error); return; }
    showToast(`${esc(r.name)} を削除しました`);
  };

  /* ---------- 日用品の置き場所 ---------- */
  const addPlace = async (name: string) => {
    if (!household) return;
    const places = [...(household.places ?? []), name];
    setHousehold({ ...household, places });
    fail((await supabase.from("households").update({ places }).eq("id", household.id)).error);
  };
  /** 置き場所の編集を保存(名前を変えた・消した場所の日用品も合わせる) */
  const savePlaces = async (next: string[], renames: [string, string][], removed: string[]) => {
    if (!household) return;
    setPlacesOpen(false);
    setHousehold({ ...household, places: next });
    setItems((xs) => xs.map((x) => {
      if (!x.place) return x;
      const r = renames.find(([o]) => o === x.place);
      if (r) return { ...x, place: r[1] };
      return removed.includes(x.place) ? { ...x, place: null } : x;
    }));
    const res = await Promise.all([
      supabase.from("households").update({ places: next }).eq("id", household.id),
      ...renames.map(([o, n]) => supabase.from("items").update({ place: n }).eq("household_id", household.id).eq("place", o)),
      ...(removed.length ? [supabase.from("items").update({ place: null }).eq("household_id", household.id).in("place", removed)] : []),
    ]);
    const err = res.find((x) => x.error)?.error ?? null;
    if (err) { loadAll(); fail(err); return; }
    showToast("📍 置き場所を保存しました");
  };
  const placeItem = (it: Item, place: string) =>
    patchItem(it, { place: place || null }, place ? `${esc(it.name)} を 📍${esc(place)} にしました` : undefined);

  const startEdit = (it: Item) => { setDetail(null); setEditing(it); setTab("add"); window.scrollTo({ top: 0 }); };
  /** タブを移る(登録画面の入力・読み取り結果・編集中の状態は消す) */
  const goTab = (t: Tab, place?: string) => { setAddPreset(""); setEditing(null); setScan(null); if (place) setStockPlace(place); setTab(t); window.scrollTo({ top: 0 }); };

  /* ---------- 画面 ---------- */
  const lastScan = useRef(""); // 最後に読み取った番号(探している間に別の番号を読んだら古い結果を捨てる)
  if (loading) return <Spinner />;
  if (loadErr || !household) {
    return (
      <div className="center"><div className="card auth">
        <div className="logo"><Ico h={withIcons("⚠️", 18)} /></div><h1>読み込めませんでした</h1>
        <p className="lead">{loadErr || "世帯が見つかりません"}<br />SQL の実行が済んでいるか確認してください。</p>
        <button className="save" onClick={() => location.reload()}>再読み込み</button>
      </div></div>
    );
  }
  const cats = household.categories;
  const foods = items.filter((i) => i.kind !== "daily");
  const daily = items.filter((i) => i.kind === "daily");
  const places = household.places ?? [];
  const urgent = mode === "daily" ? daily.filter((i) => i.type !== "none" && isUrgent(i)) : foods.filter(isUrgent);
  const isDailyDetail = detail?.kind === "daily";

  // バーコード番号が決まったとき(カメラ・番号入力の共通):わが家 → みんなの辞書 → 商品データベースの順にひく
  const handleCode = async (raw: string) => {
    const code = normCode(raw);
    setTab("add");
    lastScan.current = code;
    const bc = barcodes.find((b) => b.code === code);
    const nonce = Date.now();
    if (bc) { setMode(bc.kind === "daily" ? "daily" : "food"); setScan({ code, nonce }); return; }
    // 先にカードを開いて、探した結果はあとから入れる
    setScan({ code, nonce, pending: true });
    const { hit, offline, slow } = await lookupCode(code);
    if (lastScan.current !== code) return; // その間に別の番号を読み取った
    if (hit?.kind) setMode(hit.kind === "daily" ? "daily" : "food");
    setScan({ code, nonce: nonce + 1, hit, offline, slow, update: true });
    if (!slow) return;
    // 時間がかかって答えが来なかった:少し待って自動で調べ直す(見つかったら名前を入れる)
    const late = await lookupRetry(code);
    if (!late || lastScan.current !== code) return;
    if (late.kind) setMode(late.kind === "daily" ? "daily" : "food");
    setScan({ code, nonce: nonce + 2, hit: late, update: true, late: true });
  };

  return (
    <>
      <div className="app">
        {offlineAt && (
          <div className="offline-bar">
            📴 <b>電波がありません</b>({fmtAt(offlineAt)}ごろの内容を表示中)<br />
            見るのと、買い物リストのチェックはできます。登録や変更は電波が戻ってからにしてください。
          </div>
        )}
        <header>
          <button className="head-can" onClick={(e) => {
            const el = e.currentTarget; el.classList.remove("spin1"); void el.offsetWidth; el.classList.add("spin1");
            // くるっと回って、別の食品・日用品に変身
            setTimeout(() => setHeadIcon(SPIN_POOL[Math.floor(Math.random() * SPIN_POOL.length)]), 300);
          }} aria-label="くるっ"><Ico h={iconSvg(headIcon, 34)} /></button>
          <h1>{household.name}のストック</h1>
          <span className="date">{md(addDays(0))}</span>
          <button className="head-btn" onClick={() => setSettings(true)} aria-label="設定"><Ico h={withIcons("⚙️", 24)} /></button>
        </header>
        <div className="mode-switch">
          <button className={mode === "food" ? "on" : ""} onClick={() => setMode("food")}><Ico h={iconSvg("mode_food", 22)} /> 食品</button>
          <button className={mode === "daily" ? "on" : ""} onClick={() => setMode("daily")}><Ico h={iconSvg("mode_daily", 22)} /> 日用品</button>
        </div>

        {mode === "daily" && tab === "add" && (
          <DailyAddTab items={daily} barcodes={barcodes} places={places} defaultPlace={addPreset}
            onSaved={addPreset ? () => goTab("stock") : undefined}
            editing={editing} setEditing={setEditing} scan={scan}
            onScan={() => setScanning(true)} onCode={handleCode} onSave={saveItem} onDelete={(it) => removeItem(it, "削除しました")}
            onDetail={setDetail} onAddTo={addToExisting} onAddPlace={addPlace} toast={showToast} />
        )}
        {mode === "daily" && tab === "stock" && (
          <DailyStockTab items={daily} places={places} folder={dailyFolder} setFolder={setDailyFolder} onDetail={setDetail}
            onAddHere={(pl) => { setEditing(null); setTab("add"); setAddPreset(pl); window.scrollTo({ top: 0 }); }}
            onUseOne={consumeOne} onFinish={(it) => removeItem(it, "使い切りました 🎉")} onEditPlaces={() => setPlacesOpen(true)} />
        )}
        {mode === "food" && tab === "add" && (
          <AddTab
            cats={cats} items={foods} barcodes={barcodes} recent={recent} recipes={recipes}
            editing={editing} setEditing={setEditing} scan={scan}
            onScan={() => setScanning(true)} onCode={handleCode} onSave={saveItem}
            onDelete={(it) => removeItem(it, "削除しました")}
            onDetail={setDetail} onGo={goTab} toast={showToast}
            due={dueStores(household, foods)} onCheck={(p) => setChecking({ place: p })} onAddTo={addToExisting}
          />
        )}
        {mode === "food" && tab === "stock" && (
          <StockTab cats={cats} items={foods} place={stockPlace} setPlace={setStockPlace}
            onCheck={() => setChecking({ place: null })}
            onDetail={setDetail} onEditCats={() => setSettings(true)}
            onUseOne={consumeOne} onFinish={(it) => removeItem(it, "使い切りました 🎉")} />
        )}
        {tab === "shop" && (
          <ShopTab list={shopping} items={items} cats={cats} mode={mode}
            onAdd={(n, note) => addShopping(n, { note })} onToggle={toggleShop} onDelete={deleteShop} onClearChecked={clearChecked} />
        )}
        {mode === "food" && !simple && tab === "recipe" && (
          <RecipeTab items={foods} recipes={recipes} onCook={setCooking}
            onShop={(name, recipe) => addShopping(name, { source: "recipe", source_note: recipe })}
            onAdd={() => setRecipeEdit({ open: true, r: null })} onEdit={(r) => setRecipeEdit({ open: true, r })} />
        )}
      </div>

      <nav className="tabbar">
        <button className={tab === "add" ? "on" : ""} onClick={() => goTab("add")}><span className="i"><Ico h={iconSvg("home", 26, "#f5f1ea")} /></span>ホーム</button>
        <button className={tab === "stock" ? "on" : ""} onClick={() => goTab("stock")}>
          <span className="i"><Ico h={iconSvg("tab_stock", 26, "#f5f1ea")} /></span>ストック{urgent.length > 0 && <span className="b">{urgent.length}</span>}
        </button>
        <button className={tab === "shop" ? "on" : ""} onClick={() => goTab("shop")}>
          <span className="i"><Ico h={iconSvg("tab_shop", 26, "#f5f1ea")} /></span>買い物{shopping.filter((r) => !r.checked).length > 0 && <span className="b">{shopping.filter((r) => !r.checked).length}</span>}
        </button>
        {mode === "food" && !simple && <button className={tab === "recipe" ? "on" : ""} onClick={() => goTab("recipe")}><span className="i"><Ico h={iconSvg("tab_recipe", 26, "#f5f1ea")} /></span>レシピ</button>}
      </nav>

      <DailySheet item={isDailyDetail ? detail : null} places={places} onClose={() => setDetail(null)}
        onQty={(it, n) => (n <= 0 ? removeItem(it, "使い切りました 🎉") : patchItem(it, { qty: n }))}
        onLowQty={setLowQty}
        onDone={(it) => removeItem(it, "使い切りました 🎉")} onLow={toggleLow} onPlace={placeItem} onAddPlace={addPlace}
        onEdit={startEdit} onDelete={(it) => removeItem(it, "削除しました")} />

      <DetailSheet
        item={isDailyDetail ? null : detail} cats={cats} onClose={() => setDetail(null)}
        onQty={(it, n) => (n <= 0 ? removeItem(it, "使い切りました 🎉") : patchItem(it, { qty: n }))}
        onLowQty={setLowQty}
        onOpen={openItem} onDone={(it) => removeItem(it, "使い切りました 🎉")}
        onFreeze={freezeItem} onThaw={thawItem} onHalf={(it) => consume(it, 0.5)} onLow={toggleLow}
        onEdit={startEdit} onDelete={(it) => removeItem(it, "削除しました")}
      />

      <PlacesSheet open={placesOpen} places={places} items={daily} onClose={() => setPlacesOpen(false)} onSave={savePlaces} />

      <CookSheet recipe={cooking} items={foods} cats={cats} householdId={householdId} onClose={() => setCooking(null)} onApply={applyCook} />
      <RecipeEditSheet open={recipeEdit.open} editing={recipeEdit.r} items={foods}
        onClose={() => setRecipeEdit({ open: false, r: null })} onSave={saveRecipe} onDelete={deleteRecipe} />

      {checking && (
        <CheckMode household={household} items={foods} cats={cats} initialPlace={checking.place}
          onClose={() => setChecking(null)} onAction={checkAction} onUndo={checkUndo} onFinish={checkFinish} />
      )}

      {settings && (
        <SettingsSheet
          session={session} household={household} members={members} simple={simple} onSimple={setSimple}
          onClose={() => setSettings(false)}
          onHousehold={(h) => setHousehold(h)} onLeft={onLeft} toast={showToast}
        />
      )}

      {scanning && (
        <Scanner
          onClose={() => setScanning(false)}
          onResult={(code) => { setScanning(false); handleCode(code); }}
        />
      )}

      <div className={"toast" + (toast ? " show" : "")} key={toast?.key}>
        <span dangerouslySetInnerHTML={{ __html: toast?.html ?? "" }} />
        {toast?.extra && <button className="toast-extra" onClick={() => { const x = toast.extra!; setToast(null); x.run(); }}><Tx s={toast.extra.label} /></button>}
        {toast?.undo && <button onClick={() => undo(toast.undo!)}>元に戻す</button>}
      </div>
    </>
  );
}
