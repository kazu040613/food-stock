"use client";
import NameParts from "./NameParts";
import PlacePicker from "./PlacePicker";
import CodeInput from "./CodeInput";
import FreezeDate from "./FreezeDate";
import { qtyOf } from "@/lib/logic";
import DateField from "./DateField";
import { hitLabel } from "@/lib/dict";
import { withIcons } from "@/lib/icons";
import type { SharedHit } from "@/lib/dict";
import { CAT_STORE, CAT_TIP, FOOD_UNITS, guessFoodCat, pickCat } from "@/lib/logic";
import PackFields, { lowQtyOf, noPack, packFields, packFrom, type Pack } from "./PackFields";
import Tx from "./Tx";
import Ico from "./Ico";

import { useEffect, useMemo, useRef, useState } from "react";
import { FOODS } from "@/lib/foods";
import {
  addDays, byDeadline, catIcon, catOf, emojiOf, isIce, nameIcon, recipeIcon, storeIcon, esc, freezeDays, PLACE_NAME, qtyText, sameStock, spareCount, freezeTip, isUrgent, longLabel, lookupFood, md, S, SI, scoreRecipes,
  status, STORES,
} from "@/lib/logic";
import type { Barcode, Category, HouseRecipe, Item, ItemDraft, ItemType, Store } from "@/lib/types";

/** hit = みんなの辞書で見つかった商品(自分の家で未登録のとき) */
/** バーコードを読み取ったときの情報。pending=探している途中(カードだけ先に開く)、update=探した結果、offline=電波なしで見つからなかった */
export type ScanResult = { code: string; nonce: number; hit?: SharedHit | null; pending?: boolean; update?: boolean; offline?: boolean;
  /** slow=答えが遅くて今は見つからない(自動で調べ直す)、late=調べ直して見つかった */ slow?: boolean; late?: boolean };

type Props = {
  cats: Category[]; items: Item[]; barcodes: Barcode[]; recent: string[]; recipes: HouseRecipe[];
  editing: Item | null; setEditing: (i: Item | null) => void; scan: ScanResult | null;
  onScan: () => void; onCode: (code: string) => void; onSave: (d: ItemDraft[], editingId?: string) => void; onDelete: (i: Item) => void;
  onDetail: (i: Item) => void; onGo: (t: "stock" | "recipe", place?: string) => void; toast: (html: string) => void;
  due: Store[]; onCheck: (place: Store) => void; onAddTo: (it: Item, n: number, code?: string | null) => void;
  /** 常温の置き場所(家族で作ったもの) */
  places: string[]; onAddPlace: (name: string) => void;
};

const TYPE_HINT: Record<ItemType, string> = {
  shomi: "おいしく食べられる目安。過ぎてもすぐ食べられなくなるわけではありません。",
  shohi: "安全に食べられる期限。過ぎたら食べないようにしましょう。",
  bought: "期限表示がないものは、購入日から使い切り目安を計算します。",
  none: "アイスなど、期限の表示がないもの。期限のお知らせは出ません。冷凍庫に入れっぱなしになりやすいので、ストック確認で時々見直しましょう。",
};
const BOUGHT_DATES: [number, string][] = [[0, "今日"], [-1, "昨日"], [-2, "2日前"], [-3, "3日前"]];
const EXP_DATES: [number, string][] = [[3, "3日後"], [7, "1週間"], [14, "2週間"], [30, "1ヶ月"], [90, "3ヶ月"], [180, "半年"], [365, "1年"]];

const empty = () => ({
  name: "", cat: "other", store: "fridge" as Store, type: "shomi" as ItemType, date: addDays(7),
  est: 7, qty: 1, unit: "個", memo: "", opened: false, code: "", place: "",
  freeze: false, freezeQty: 1, frozenDays: 30, frozenAt: addDays(0), restStore: "fridge" as Store,
});

export default function AddTab(p: Props) {
  const { cats, items, barcodes } = p;
  const [f, setF] = useState(empty);
  const [picked, setPicked] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [looking, setLooking] = useState(false); // 名前を探している途中
  const [more, setMore] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const editing = p.editing;
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  const [pack, setPack] = useState<Pack>(noPack());   // 箱・パック買い
  const [lowQty, setLowQty] = useState("");          // 残り◯で買い物リストへ
  const [autoName, setAutoName] = useState(false); // 初めてのバーコード:名前を入れながら分類も自動で決める
  const draftNameRef = useRef<HTMLInputElement>(null);
  const reset = () => { setAutoName(false); setF(empty()); setPicked(false); setShowCode(false); setMore(false); setPack(noPack()); setLowQty(""); p.setEditing(null); };
  const scrollToDraft = () => setTimeout(() => draftRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);

  /** 名前を決めたら、カテゴリ・保存場所などを自動で入れる */
  const unitRef = useRef<HTMLInputElement>(null);
  const pick = (name: string, preset?: Partial<Barcode>) => {
    const known = preset ?? barcodes.find((b) => b.name === name);
    const food = lookupFood(name);
    const guess = guessFoodCat(name);
    const src = known ?? (food ? { cat: food.cat, store: food.st, type: food.type, unit: food.unit, est: food.fd ?? null }
      : guess ? { cat: guess, store: CAT_STORE[guess] } : {});
    const type = (src.type ?? (isIce(name) ? "none" : "shomi")) as ItemType; // アイスは期限の表示がない
    setF((x) => ({
      // 覚えている分類が「その他」でも、名前から分かるときはそちらを使う(例:前に「その他」で登録した飲み物)
      ...x, name, cat: pickCat(src.cat === "other" && guess ? guess : src.cat, cats), store: (src.store ?? "fridge") as Store, type,
      unit: src.unit ?? "個", est: src.est ?? food?.fd ?? 7, date: addDays(type === "bought" ? 0 : 7),
      place: known?.place ?? "", // 前に選んだ常温の置き場所

      freeze: false, freezeQty: x.qty, frozenDays: freezeDays(name) || 30, frozenAt: addDays(0),
    }));
    // 前に箱で登録したことがあるバーコード・商品なら、入数も入れる
    setPack(known?.pack_size ? { ...packFrom({ pack_size: known.pack_size, pack_unit: known.pack_unit }), packs: 1 } : noPack());
    setLowQty(known?.low_qty != null ? String(known.low_qty) : "");
    setPicked(true);
    scrollToDraft();
  };

  /** 登録カードで名前を直したとき(初めてのバーコードなら、カテゴリ・保存場所も名前から決め直す) */
  const onDraftName = (v: string) => {
    if (!autoName) { set({ name: v }); return; }
    const food = lookupFood(v);
    const guess = guessFoodCat(v);
    const src = food ? { cat: food.cat, store: food.st, type: food.type, unit: food.unit } : guess ? { cat: guess, store: CAT_STORE[guess] } : null;
    const ice = isIce(v) ? { type: "none" as ItemType } : {};
    set(src ? { name: v, cat: pickCat(src.cat, cats), store: src.store as Store, ...(src.type ? { type: src.type as ItemType } : {}), ...(src.unit ? { unit: src.unit } : {}), ...ice } : { name: v, ...ice });
  };

  // 編集開始
  useEffect(() => {
    if (!editing) return;
    setF({ name: editing.name, cat: editing.cat, store: editing.store, type: editing.type, date: editing.date,
      est: editing.est ?? 7, qty: editing.qty, unit: editing.unit, memo: editing.memo, opened: editing.opened, code: editing.code ?? "", place: editing.place ?? "",
      freeze: Boolean(editing.frozen_at && !editing.thawed_at), freezeQty: editing.qty,
      frozenDays: editing.frozen_days ?? (freezeDays(editing.name) || 30), frozenAt: editing.frozen_at ?? addDays(0), restStore: "fridge" as Store });
    setPack(packFrom(editing)); setLowQty(editing.low_qty != null ? String(editing.low_qty) : "");
    setPicked(true); setMore(true); setShowCode(Boolean(editing.code));
    scrollToDraft();
  }, [editing]);

  // バーコードを読み取ったとき
  useEffect(() => {
    if (!p.scan) return;
    const known = barcodes.find((b) => b.code === p.scan!.code);
    p.setEditing(null);
    setLooking(Boolean(p.scan.pending));
    if (p.scan.pending) {
      // 探している間もカードを開いておく(置き場所や数を先に選べる)
      setF({ ...empty(), code: p.scan.code }); pick(""); setAutoName(true); setShowCode(true);
      return;
    }
    if (known) {
      setF(empty());
      pick(known.name, known);
      p.toast(`${nameIcon(known.name, 22, known.cat)} ${esc(known.name)}<br>期限を選んで登録してね`);
    } else {
      // 探した結果:探している間に入れた名前は、見つかった名前で上書きする
      if (!p.scan.update) { setF({ ...empty(), name: "" }); setPicked(false); }
      const hit = p.scan.hit;
      if (hit && p.scan.late && f.name.trim()) {
        // 待っている間に名前を入れていたら、上書きせずに知らせるだけ
        p.toast(`🔍 ${hitLabel(hit)}では<br><b>${esc(hit.name)}</b> でした(入れた名前のままでも大丈夫)`);
        return;
      } else if (hit) {
        pick(hit.name, hit);
        p.toast(`🔍 ${hitLabel(hit)}で見つかりました<br><b>${esc(hit.name)}</b>(名前が違ったら直してね)`);
      } else {
        p.toast(p.scan.offline ? "📴 電波がないため探せませんでした<br>名前を入れてください"
          : p.scan.slow ? "⏳ 商品データベースの返事が遅れています<br>自動で調べ直します(そのまま待つか、名前を入れてね)"
          : "✏️ まだ辞書にない商品です<br>パッケージの名前を入れてね(次からは自動で出ます)");
        if (!p.scan.update) { pick(""); setAutoName(true); }
        setTimeout(() => draftNameRef.current?.focus(), 400);
      }
    }
    setF((x) => ({ ...x, code: p.scan!.code }));
    setShowCode(true);
  }, [p.scan]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    const name = f.name.trim();
    if (!name) { (picked ? draftNameRef : nameRef).current?.focus(); return; }
    const pf = packFields(pack, qtyOf(f.qty));
    const qty = pf.qty;
    const days = Math.max(1, Number(f.frozenDays) || 30);
    const base: ItemDraft = {
      name, cat: f.cat, store: f.store, type: f.type, date: f.date || addDays(0),
      est: f.type === "bought" ? Math.max(1, Number(f.est) || 7) : null,
      qty, unit: f.unit.trim() || "個", memo: f.memo.trim(),
      opened: f.opened, opened_at: f.opened ? (editing?.opened_at ?? addDays(0)) : null,
      code: f.code.trim() || null,
      frozen_at: null, frozen_days: null, thawed_at: null,
      pack_size: pf.pack_size, pack_unit: pf.pack_unit, low_qty: lowQtyOf(lowQty),
      place: f.store === "room" ? f.place || null : null, // 置き場所は常温のときだけ
    };
    if (editing) {
      const wasFrozen = Boolean(editing.frozen_at && !editing.thawed_at);
      const draft: ItemDraft = f.freeze
        ? { ...base, store: "freezer", place: null, frozen_at: f.frozenAt || (wasFrozen ? editing.frozen_at : addDays(0)), frozen_days: days, thawed_at: null }
        : { ...base, frozen_at: editing.thawed_at ? editing.frozen_at : null, frozen_days: editing.thawed_at ? editing.frozen_days : null, thawed_at: editing.thawed_at };
      p.onSave([draft], editing.id);
    } else if (f.freeze) {
      const n = Math.min(qty, Math.max(1, Number(f.freezeQty) || qty));
      const frozen: ItemDraft = { ...base, qty: n, store: "freezer", place: null, opened: false, opened_at: null,
        frozen_at: f.frozenAt || addDays(0), frozen_days: days };
      p.onSave(n < qty ? [frozen, { ...base, qty: qty - n, store: f.restStore === "freezer" ? "fridge" : f.restStore, place: f.restStore === "room" ? f.place || null : null }] : [frozen]);
    } else {
      p.onSave([base]);
    }
    reset();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /* ----- 候補 ----- */
  const known = useMemo(
    () => [...new Set([...items.map((i) => i.name), ...barcodes.map((b) => b.name), ...FOODS.map((x) => x.k[0])])],
    [items, barcodes],
  );
  const q = f.name.trim();
  const cands = !picked && q ? known.filter((n) => n.includes(q) || q.includes(n)).slice(0, 5) : [];
  // よく買う野菜と肉だけを固定で出す(登録済みの物は候補に出さない)
  const suggest = ["キャベツ", "玉ねぎ", "にんじん", "じゃがいも", "もやし", "長ねぎ", "トマト", "きゅうり", "鶏肉", "豚肉", "牛肉", "ひき肉"];

  const food = lookupFood(f.name);
  const cat = catOf(cats, f.cat);
  const fzDays = freezeDays(f.name);
  const fzN = Math.min(f.qty, Math.max(1, Number(f.freezeQty) || f.qty));
  const split = f.freeze && fzN < f.qty;
  /** 「冷凍」を選んだとき、冷凍した日を記録するか(冷凍食品・アイスは最初から冷凍なので記録しない) */
  const freezable = f.cat !== "frozen" && !isIce(f.name);
  /** 肉・魚・野菜(バーコードなし)は、名前だけで十分 */
  const simpleName = ["meat", "veg"].includes(f.cat) && !f.code;
  const chooseStore = (k: Store) => {
    setAutoName(false);
    if (k === "freezer" && freezable) set({ store: k, freeze: true, freezeQty: f.qty, opened: false, restStore: f.store === "freezer" ? f.restStore : f.store });
    else set({ store: k, freeze: false });
  };
  // 置き場所で「冷凍」を選んだら、冷凍した日と目安を入れる欄を出す
  const freezeBox = f.store === "freezer" && freezable ? (
            <div className="freeze-box on">
              <b className="pick-h">期限の決め方</b>
              <div className="type-seg fz-mode">
                {([["date", "冷凍日から"], ["pkg", "パッケージ"], ["none", "期限なし"]] as const).map(([m, l]) => {
                  const on = m === "date" ? f.freeze : m === "none" ? !f.freeze && f.type === "none" : !f.freeze && f.type !== "none";
                  return (
                    <button key={m} type="button" className={on ? "on" : ""} onClick={() => set(
                      m === "date" ? { freeze: true, freezeQty: f.qty }
                      : m === "none" ? { freeze: false, type: "none" as ItemType }
                      : { freeze: false, type: (f.type === "shohi" ? "shohi" : "shomi") as ItemType },
                    )}>{l}</button>
                  );
                })}
              </div>
              <div className="hint fz-mode-hint">{f.freeze ? "冷凍した日から、目安の日数で期限を決めます(自分で冷凍した肉・野菜など)"
                : f.type === "none" ? "期限のお知らせは出ません。冷凍庫の中を時々見直しましょう"
                : "パッケージの賞味期限・消費期限を、下で入れてください(冷凍で売っていた物など)"}</div>
              {f.freeze && <>
              <b className="pick-h"><Ico h={withIcons("🧊", 18)} /> 冷凍した日と目安</b>
              {!editing && f.qty > 1 && (
                <div className="row" style={{ marginTop: 10 }}>
                  <span style={{ fontSize: 13 }}>冷凍する数</span>
                  <div className="stepper" style={{ marginLeft: "auto" }}>
                    <button onClick={() => set({ freezeQty: Math.max(1, fzN - 1) })}>−</button>
                    <input type="number" min={1} max={f.qty} value={fzN} onChange={(e) => set({ freezeQty: Number(e.target.value) })} />
                    <span className="unit">/ {f.qty}{f.unit || "個"}</span>
                    <button onClick={() => set({ freezeQty: Math.min(f.qty, fzN + 1) })}>＋</button>
                  </div>
                </div>
              )}
              <FreezeDate at={f.frozenAt} days={f.frozenDays} onAt={(v) => set({ frozenAt: v })} onDays={(n) => set({ frozenDays: n })} />
              <div className="hint">
                {split && <>残り{f.qty - fzN}{f.unit || "個"}は{S[f.restStore === "freezer" ? "fridge" : f.restStore]}で登録します<br /></>}
                {freezeTip(f.name) && <><Ico h={withIcons("💡", 18)} /> {freezeTip(f.name)}</>}
              </div>
              </>}
            </div>
  ) : null;
  const dups = picked ? sameStock(items, f.name, editing?.id) : [];
  const isBought = f.type === "bought";
  const dates = isBought ? BOUGHT_DATES : EXP_DATES;

  /* ----- ホームの要約 ----- */
  const recentItems = p.recent.map((id) => items.find((i) => i.id === id)).filter((x): x is Item => Boolean(x));
  const hurry = items.filter(isUrgent).sort(byDeadline);
  const top = scoreRecipes(items, p.recipes).find((x) => !x.miss.length);

  return (
    <div className="tab on">
      <div className="scan">
        <button className="scan-btn" onClick={p.onScan}>
          <span className="ic"><Ico h={withIcons("📷", 30)} /></span>
          <span><b>バーコードで登録</b><small>カメラをかざすだけ</small></span>
        </button>
        <button className="key-btn" onClick={() => setShowCode((s) => !s)}><span><Ico h={withIcons("⌨️", 18)} /></span>番号</button>
      </div>
      {showCode && (
        <CodeInput value={f.code} onChange={(v) => set({ code: v })} onLookup={p.onCode}
          status={looking ? "🔍 探しています…" : undefined} />
      )}

      <div className={"search-box" + (q ? " has" : "")}>
        <span className="lead"><Ico h={withIcons("🔍", 22)} /></span>
        <input ref={nameRef} placeholder="食品名で登録(例:キャベツ)" autoComplete="off" value={f.name}
          onChange={(e) => { set({ name: e.target.value }); if (!editing) setPicked(false); }}
          onKeyDown={(e) => { if (e.key === "Enter" && q) pick(q); }} />
        <button className="clear" onClick={reset} aria-label="クリア">✕</button>
      </div>

      {cands.length > 0 || (!picked && q) ? (
        <div className="candidates show">
          {cands.map((n) => {
            const x = lookupFood(n);
            return (
              <button key={n} className="cand" onClick={() => pick(n)}>
                <span className="e"><Ico h={nameIcon(n, 24)} /></span>{n}<small>{x ? <><Ico h={storeIcon(x.st, 13)} /> {S[x.st]}</> : ""}</small>
              </button>
            );
          })}
          {!cands.includes(q) && <button className="cand" onClick={() => pick(q)}><span className="e">➕</span>「{q}」で登録</button>}
        </div>
      ) : null}
      {!q && !picked && (
        <div className="chips">
          {suggest.map((n) => (
            <button key={n} className="chip" onClick={() => pick(n)}><span className="e"><Ico h={nameIcon(n, 20)} /></span>{n}</button>
          ))}
        </div>
      )}

      {picked && (
        <div ref={draftRef} className={"draft card show" + (editing ? " editing" : "")}>
          {editing && <div className="edit-bar"><Ico h={withIcons("✏️", 18)} /> 編集中 <button onClick={reset}>やめる</button></div>}
          <div className="draft-head">
            <div className="big-emoji"><Ico h={food ? nameIcon(f.name, 44) : catIcon(cat, 44)} /></div>
            <div>
              <div className="nm">{f.name || <span className="nm-empty">{looking ? "🔍 探しています…" : "名前を入れてください"}</span>}</div>
            </div>
          </div>

          <div className="block pick-block">
            <b className="pick-h">どこに置く?</b>
            <div className="store-pick">
              {STORES.map((k) => (
                <button key={k} className={f.store === k ? "on" : ""} onClick={() => chooseStore(k)}>
                  <Ico h={storeIcon(k, 26)} /><span>{S[k]}</span>
                </button>
              ))}
            </div>
            {freezeBox}
            {f.store === "room" && <>
              <b className="pick-h">常温のどこ?<small className="pick-sub">(なくてもOK)</small></b>
              <PlacePicker food places={p.places} value={f.place} onChange={(v) => set({ place: v })} onAdd={p.onAddPlace} />
            </>}
            <b className="pick-h">種類</b>
            <div className="cat-pick">
              {cats.map((c) => (
                <button key={c.id} className={f.cat === c.id ? "on" : ""} onClick={() => { setAutoName(false); set({ cat: c.id, ...(c.id === "frozen" ? { freeze: false } : {}) }); }}>
                  <Ico h={catIcon(c, 18)} />{c.name}
                </button>
              ))}
            </div>
          </div>

          <div className="draft-name">
            <div className="dn-label">{looking ? "🔍 商品名を探しています…(先に置き場所や数を選べます)" : simpleName ? "名前" : "名前(メーカー → 商品名 → 内容量)"}</div>
            <NameParts ref={draftNameRef} compact noPreview simple={simpleName} value={f.name} onChange={onDraftName} />
          </div>

          {!editing && dups.length > 0 && (
            <div className="dup-box">
              <b>⚠ すでにストックにあります</b>
              {dups.map((d) => (
                <div key={d.id} className="dup-row">
                  <span><Ico h={emojiOf(d, cats, 18)} /> {d.name}<small>{S[d.store]}・{qtyText(d)}<Tx s={d.low_at ? "・🛒残りわずか" : ""} /></small></span>
                  <button onClick={() => { p.onAddTo(d, packFields(pack, qtyOf(f.qty)).qty, f.code.trim() || null); reset(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                    これに＋{packFields(pack, qtyOf(f.qty)).qty}
                  </button>
                </div>
              ))}
              <small className="dup-note">別の物として登録するときは、そのまま下の「登録する」を押してください</small>
            </div>
          )}

          <div className="tip">
            <b><Ico h={storeIcon(f.store, 18)} /> {S[f.store]}で保存</b>
            {food?.ost && food.ost !== f.store
              ? <span className="warn">⚠ 開封したら <Ico h={storeIcon(food.ost, 16)} /> {S[food.ost]} へ(目安{food.od}日)</span>
              : food?.od ? <>・開封後は{food.od}日くらいで</> : null}
            {(food?.tip ?? CAT_TIP[f.cat]) && <span className="ln"><Ico h={withIcons("💡", 18)} /> {food?.tip ?? CAT_TIP[f.cat]}</span>}
            {food && fzDays === 0 && f.cat !== "season" && <span className="ln" style={{ color: "var(--sub)" }}><Ico h={withIcons("❄️", 18)} /> 冷凍には向きません</span>}
            {!food && <span className="ln" style={{ color: "var(--sub)" }}>保存方法データがない食品です。置き場所と種類は上で選べます。</span>}
            {food && <span className="ln note-src">※日数は目安です。商品の表示を優先してください</span>}
          </div>

          {!f.freeze && !(f.store === "freezer" && freezable && f.type === "none") && <div className="block">
            <div className="block-h">
              <b>{isBought ? "いつ買った?" : f.type === "shohi" ? "消費期限は?" : f.type === "none" ? "期限の表示なし" : "賞味期限は?"}</b>
            </div>
            <div className="type-seg">
                {((f.store === "freezer" && freezable ? ["shomi", "shohi"] : ["shomi", "shohi", "bought", "none"]) as ItemType[]).map((t) => (
                  <button key={t} className={f.type === t ? "on" : ""}
                    onClick={() => set({ type: t, ...(editing ? {} : { date: addDays(t === "bought" ? 0 : 7) }) })}>
                    {({ shomi: "賞味期限", shohi: "消費期限", bought: "購入日", none: "期限なし" } as Record<ItemType, string>)[t]}
                  </button>
                ))}
            </div>
            {f.type !== "none" && <><div className="dates">
              {dates.map(([n, l]) => {
                const v = addDays(n);
                return (
                  <button key={n} className={"dchip" + (v === f.date ? " on" : "")} onClick={() => set({ date: v })}>
                    {l}<small>{md(v)}</small>
                  </button>
                );
              })}
            </div>
            <DateField label={isBought ? "購入日" : f.type === "shohi" ? "消費期限" : "賞味期限"} past={isBought}
              value={f.date} onChange={(v) => set({ date: v })} />
            {isBought && <div className="date-after">→ {md(addDays(Number(f.est) || 7, f.date || addDays(0)))}ごろまでに使う目安</div>}
            </>}
            <div className="hint">{TYPE_HINT[f.type]}</div>
          </div>}

          <div className="block row">
            {!pack.on && <div className="stepper">
              <button onClick={() => set({ qty: f.qty > 1 ? Math.round((f.qty - 1) * 100) / 100 : 0.5 })}>−</button>
              <input type="number" inputMode="decimal" min={0.5} step="any" value={f.qty} onChange={(e) => set({ qty: Number(e.target.value) })} />
              <button onClick={() => set({ qty: Math.round((f.qty + 1) * 100) / 100 })}>＋</button>
            </div>}
            {!pack.on && <label className="pill-select">
              <span>単位:{f.unit || "個"}</span>
              <select value={FOOD_UNITS.includes(f.unit) ? f.unit : ""}
                onChange={(e) => {
                  if (e.target.value === "__own") { setMore(true); setTimeout(() => { unitRef.current?.focus(); unitRef.current?.select(); }, 50); return; }
                  set({ unit: e.target.value });
                }}>
                {!FOOD_UNITS.includes(f.unit) && <option value="">{f.unit}</option>}
                {FOOD_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
                <option value="__own">自分で入力…</option>
              </select>
            </label>}
            <label className="toggle adv">
              <input type="checkbox" checked={f.opened} onChange={(e) => set({ opened: e.target.checked })} />
              <span className="sw" />開封済み
            </label>
          </div>
          <div className="block">
            <PackFields pack={pack} setPack={setPack} unit={f.unit} units={FOOD_UNITS} setUnit={(u) => set({ unit: u })} lowQty={lowQty} setLowQty={setLowQty} />
          </div>

          <details className="more" open={more} onToggle={(e) => setMore((e.target as HTMLDetailsElement).open)}>
            <summary>詳しく設定</summary>
            <div className="fields">
              <div className="f"><label>単位</label><input ref={unitRef} value={f.unit} placeholder="例:玉、尾" onChange={(e) => set({ unit: e.target.value })} /></div>
              {isBought && (
                <div className="f"><label>使い切り目安(日)</label>
                  <input type="number" min={1} value={f.est} onChange={(e) => set({ est: Number(e.target.value) })} /></div>
              )}
              <div className="f full"><label>メモ</label>
                <input value={f.memo} placeholder="半分使用、など" onChange={(e) => set({ memo: e.target.value })} /></div>
            </div>
          </details>

          <button className="save" onClick={save}><Tx s={editing ? "更新する"
            : !f.freeze ? `${f.store === "freezer" ? "冷凍庫" : S[f.store]}に登録する`
            : split ? `❄️ 冷凍${fzN}・${S[f.restStore === "freezer" ? "fridge" : f.restStore]}${f.qty - fzN}で登録する` : "❄️ 冷凍で登録する"} /></button>
          {editing && (
            <button className="save" style={{ background: "none", color: "var(--red)", marginTop: 4, padding: 8 }}
              onClick={() => { p.onDelete(editing); reset(); }}>この食品を削除</button>
          )}
        </div>
      )}

      {recentItems.length > 0 && (
        <>
          <div className="h2"><Ico h={withIcons("✅", 18)} /> さっき登録したもの</div>
          <div className="recent">
            {recentItems.map((i) => (
              <div key={i.id} className="recent-item">
                <span className="e"><Ico h={emojiOf(i, cats, 26)} /></span>
                <div>{i.name}<br /><small>{S[i.store]}・{longLabel(i)}</small></div>
                <button onClick={() => p.setEditing(i)}>編集</button>
              </div>
            ))}
          </div>
        </>
      )}

      {p.due.length > 0 && !picked && (
        <div className="check-banners">
          {p.due.map((st) => (
            <button key={st} className="check-banner" onClick={() => p.onCheck(st)}>
              <span><Ico h={storeIcon(st, 18)} /> {PLACE_NAME[st]}の確認の時期です</span><b>確認する ›</b>
            </button>
          ))}
        </div>
      )}

      <div className="h2 adv">いまのストック <span className="sub">{items.length}品</span>
        <button className="link" onClick={() => p.onGo("stock", "all")}>一覧へ →</button></div>
      <div className="places">
        {STORES.map((k) => {
          const g = items.filter((i) => i.store === k);
          const u = g.filter(isUrgent).length;
          return (
            <button key={k} className="place" onClick={() => p.onGo("stock", k)}>
              {u > 0 && <span className="dot">{u}</span>}
              <div className="e"><Ico h={storeIcon(k, 26)} /></div><div className="n">{g.length}</div><div className="l">{S[k]}</div>
            </button>
          );
        })}
      </div>

      {items.some((i) => i.low_at) && (
        <>
          <div className="h2 adv"><Ico h={withIcons("🛒", 18)} /> 残りわずか <span className="sub">買い物のときにチェック</span></div>
          <div className="low-list">
            {items.filter((i) => i.low_at).map((i) => (
              <button key={i.id} className="low-chip" onClick={() => p.onDetail(i)}>
                <Ico h={emojiOf(i, cats, 18)} />{i.name}
                {spareCount(i) > 0 && <small>予備{spareCount(i)}</small>}
              </button>
            ))}
          </div>
        </>
      )}

      <div className="h2"><Ico h={withIcons("⏰", 18)} /> 早めに使いたい</div>
      {hurry.length ? (
        <div className="hurry">
          {hurry.map((i) => (
            <button key={i.id} className={"hcard " + status(i)} onClick={() => p.onDetail(i)}>
              <div className="e"><Ico h={emojiOf(i, cats, 30)} /></div><div className="n">{i.name}</div><div className="d">{longLabel(i)}</div>
            </button>
          ))}
        </div>
      ) : <div className="calm"><Ico h={withIcons("✨", 18)} /> 急いで使うものはありません</div>}

      {top && (
        <>
          <div className="h2 adv"><Ico h={withIcons("🍳", 18)} /> 今日のおすすめ</div>
          <button className="rmini" onClick={() => p.onGo("recipe")}>
            <span className="e"><Ico h={recipeIcon(top.r, 30)} /></span>
            <div><b>{top.r.n}</b><small>{top.hot.length ? top.hot.map((x) => x.name).join("・") + " を使い切れる" : "今ある食材で作れます"}</small></div>
            <span className="go">›</span>
          </button>
        </>
      )}
    </div>
  );
}
