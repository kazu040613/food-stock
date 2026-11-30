"use client";

import { useMemo, useState } from "react";
import SwipeRow from "./SwipeRow";
import { FOODS } from "@/lib/foods";
import { catOf, lookupFood, sameThing, SHOP_ORDER, spareCount } from "@/lib/logic";
import type { Category, Item, ShoppingItem } from "@/lib/types";

const SOURCE_TAG: Record<ShoppingItem["source"], string> = { manual: "", low: "🛒 残りわずか", used: "使い切った", recipe: "🍳" };

export default function ShopTab({ list, items, cats, onAdd, onToggle, onDelete, onClearChecked }: {
  list: ShoppingItem[]; items: Item[]; cats: Category[];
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
    const base = ["牛乳", "卵", "食パン", "納豆", "豆腐", "キャベツ", "玉ねぎ", "にんじん", "鶏肉", "豚肉", "バナナ", "もやし"];
    const names: string[] = [];
    [...items.map((i) => i.name), ...base].forEach((n) => { if (!names.some((m) => sameThing(m, n))) names.push(n); });
    return names.filter((n) => !list.some((r) => !r.checked && sameThing(r.name, n))).slice(0, 12);
  }, [items, list]);

  const q = name.trim();
  const cands = q ? [...new Set([...items.map((i) => i.name), ...FOODS.map((f) => f.k[0])])].filter((n) => n.includes(q) && n !== q).slice(0, 4) : [];

  const row = (r: ShoppingItem) => {
    const linked = r.item_id ? items.find((i) => i.id === r.item_id) : undefined;
    const sp = linked ? spareCount(linked) : 0;
    const e = lookupFood(r.name)?.e ?? catOf(cats, r.cat).icon;
    return (
      <SwipeRow key={r.id} leftLabel="削除" rightLabel="" allowRight={false} onLeft={() => onDelete(r)} onRight={() => {}}>
        <button className={"shop-row" + (r.checked ? " checked" : "")} onClick={() => onToggle(r)}>
          <span className="shop-check">{r.checked ? "✓" : ""}</span>
          <span className="e">{e}</span>
          <span className="body">
            <span className="nm">{r.name}{r.note && <small className="shop-note">{r.note}</small>}</span>
            {(r.source !== "manual" || sp > 0) && (
              <span className="shop-tags">
                {SOURCE_TAG[r.source] && <span className={"tag src-" + r.source}>{SOURCE_TAG[r.source]}{r.source === "recipe" && r.source_note ? " " + r.source_note : ""}</span>}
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
              <button key={n} className="chip" onClick={() => add(n)}><span className="e">{lookupFood(n)?.e ?? "📦"}</span>{n}</button>
            ))}
          </div>
        )}
      </div>

      {!list.length ? (
        <div className="empty"><span className="e">🛒</span>買うものはまだありません。<br />「そろそろなくなる」を付けた物や、使い切った物も入れられます</div>
      ) : (
        <>
          {SHOP_ORDER.map((c) => {
            const g = open.filter((r) => (SHOP_ORDER.includes(r.cat) ? r.cat : "other") === c);
            if (!g.length) return null;
            const cat = catOf(cats, c);
            return (
              <div key={c}>
                <div className="group-h">{cat.icon} {cat.name}<small>{g.length}</small></div>
                <div className="list">{g.map(row)}</div>
              </div>
            );
          })}
          {!open.length && <div className="calm" style={{ marginTop: 16 }}>✨ 全部カゴに入れました</div>}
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
