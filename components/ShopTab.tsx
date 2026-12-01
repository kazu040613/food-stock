"use client";
import Tx from "./Tx";
import { withIcons } from "@/lib/icons";
import Ico from "./Ico";

import { useMemo, useState } from "react";
import SwipeRow from "./SwipeRow";
import { FOODS } from "@/lib/foods";
import { catIcon, catOf, emojiOf, lookupFood, sameThing, SHOP_ORDER, spareCount } from "@/lib/logic";
import { DAILY_SUGGEST, dailyCat, guessDailyCat, isDailyCat } from "@/lib/daily";
import type { Category, Item, Kind, ShoppingItem } from "@/lib/types";

/** 買い物の行のアイコン */
const iconOf = (name: string, cat: string, cats: Category[], size = 26) => {
  const d = isDailyCat(cat) ? cat : guessDailyCat(name);
  return emojiOf({ name, cat: d ?? cat, kind: d ? "daily" : "food" }, cats, size);
};

const SOURCE_TAG: Record<ShoppingItem["source"], string> = { manual: "", low: "🛒 残りわずか", used: "使い切った", recipe: "🍳" };

export default function ShopTab({ list, items, cats, mode, onAdd, onToggle, onDelete, onClearChecked }: {
  list: ShoppingItem[]; items: Item[]; cats: Category[]; mode: Kind;
  onAdd: (name: string, note: string) => void;
  onToggle: (row: ShoppingItem) => void;
  onDelete: (row: ShoppingItem) => void;
  onClearChecked: () => void;
}) {
  const [name, setName] = useState("");
  const [note, setNote] = useState("");

  const open = list.filter((r) => !r.checked);
  const done = list.filter((r) => r.checked);
  const add = (n = name) => {
    const v = n.trim();
    if (!v) return;
    onAdd(v, note.trim());
    setName(""); setNote("");
  };

  // 候補:ストックに登録したことがある物+定番(リストにある物は除く)
  const suggest = useMemo(() => {
    const base = mode === "daily" ? DAILY_SUGGEST.map(([n]) => n)
      : ["牛乳", "卵", "食パン", "納豆", "豆腐", "キャベツ", "玉ねぎ", "にんじん", "鶏肉", "豚肉", "バナナ", "もやし"];
    const names: string[] = [];
    [...items.filter((i) => (i.kind ?? "food") === mode).map((i) => i.name), ...base].forEach((n) => { if (!names.some((m) => sameThing(m, n))) names.push(n); });
    return names.filter((n) => !list.some((r) => !r.checked && sameThing(r.name, n))).slice(0, 12);
  }, [items, list, mode]);

  const q = name.trim();
  const cands = q ? [...new Set([...items.map((i) => i.name), ...FOODS.map((f) => f.k[0]), ...DAILY_SUGGEST.map(([n]) => n)])].filter((n) => n.includes(q) && n !== q).slice(0, 4) : [];

  const row = (r: ShoppingItem) => {
    const linked = r.item_id ? items.find((i) => i.id === r.item_id) : undefined;
    const sp = linked ? spareCount(linked) : 0;
    const e = iconOf(r.name, r.cat, cats);
    return (
      <SwipeRow key={r.id} leftLabel="削除" rightLabel="" allowRight={false} onLeft={() => onDelete(r)} onRight={() => {}}>
        <button className={"shop-row" + (r.checked ? " checked" : "")} onClick={() => onToggle(r)}>
          <span className="shop-check">{r.checked ? "✓" : ""}</span>
          <span className="e"><Ico h={e} /></span>
          <span className="body">
            <span className="nm">{r.name}{r.note && <small className="shop-note">{r.note}</small>}</span>
            {(r.source !== "manual" || sp > 0) && (
              <span className="shop-tags">
                {SOURCE_TAG[r.source] && <span className={"tag src-" + r.source}><Tx s={SOURCE_TAG[r.source]} />{r.source === "recipe" && r.source_note ? " " + r.source_note : ""}</span>}
                {sp > 0 && <span className="tag spare">予備{sp}あり</span>}
              </span>
            )}
          </span>
        </button>
      </SwipeRow>
    );
  };

  return (
    <div className="tab on">
      <div className="shop-add card">
        <div className="row">
          <input className="shop-input" placeholder="買うものを入力" value={name}
            onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
          <button className="shop-add-btn" onClick={() => add()} disabled={!q}>追加</button>
        </div>
        {q && (
          <input className="shop-input note" placeholder="数やメモ(任意:2本、安ければ など)" value={note}
            onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
        )}
        {cands.length > 0 && (
          <div className="chips">{cands.map((n) => <button key={n} className="chip" onClick={() => add(n)}>＋{n}</button>)}</div>
        )}
        {!q && (
          <div className="chips">
            {suggest.map((n) => (
              <button key={n} className="chip" onClick={() => add(n)}><span className="e"><Ico h={iconOf(n, items.find((i) => i.name === n)?.cat ?? "other", cats, 20)} /></span>{n}</button>
            ))}
          </div>
        )}
      </div>

      {!list.length ? (
        <div className="empty"><span className="e"><Ico h={withIcons("🛒", 48)} /></span>買うものはまだありません。<br />「そろそろなくなる」を付けた物や、使い切った物も入れられます</div>
      ) : (
        <>
          {SHOP_ORDER.map((c) => {
            const g = open.filter((r) => (SHOP_ORDER.includes(r.cat) ? r.cat : "other") === c);
            if (!g.length) return null;
            const cat = catOf(cats, c);
            return (
              <div key={c}>
                <div className="group-h"><Ico h={catIcon(cat, 18)} /> {cat.name}<small>{g.length}</small></div>
                <div className="list">{g.map(row)}</div>
              </div>
            );
          })}
          {!open.length && <div className="calm" style={{ marginTop: 16 }}><Ico h={withIcons("✨", 18)} /> 全部カゴに入れました</div>}
          {done.length > 0 && (
            <>
              <div className="group-h">✓ カゴに入れた<small>{done.length}</small>
                <button className="link" style={{ marginLeft: "auto" }} onClick={onClearChecked}>片付ける</button></div>
              <div className="list">{done.map(row)}</div>
            </>
          )}
          <p className="hint" style={{ textAlign: "center", marginTop: 16 }}>タップでカゴに入れる・左にスワイプで削除</p>
        </>
      )}
    </div>
  );
}
