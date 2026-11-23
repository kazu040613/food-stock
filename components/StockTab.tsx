"use client";

import { useState } from "react";
import { badge, byDeadline, emojiOf, isUrgent, S, SI, status, STORES } from "@/lib/logic";
import type { Category, Item, Status } from "@/lib/types";

const GROUPS: [Status, string, string][] = [
  ["expired", "期限切れ", "var(--red)"],
  ["soon", "3日以内", "var(--orange)"],
  ["week", "1週間以内", "var(--yellow)"],
  ["ok", "まだ大丈夫", "var(--accent-2)"],
];

export default function StockTab({ cats, items, place, setPlace, onDetail, onEditCats }: {
  cats: Category[]; items: Item[]; place: string; setPlace: (p: string) => void;
  onDetail: (i: Item) => void; onEditCats: () => void;
}) {
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");

  const inPlace = items.filter((i) => place === "all" || i.store === place);
  const cnt = (id: string) => inPlace.filter((i) => id === "all" || i.cat === id).length;
  const curCat = cat !== "all" && !cnt(cat) ? "all" : cat;
  let list = inPlace.filter((i) => curCat === "all" || i.cat === curCat);
  if (q) { const s = q.toLowerCase(); list = list.filter((i) => (i.name + i.memo).toLowerCase().includes(s)); }
  list = [...list].sort(byDeadline);

  const places: [string, string, string][] = [["all", "🏠", "すべて"], ...STORES.map((k) => [k, SI[k], S[k]] as [string, string, string])];

  return (
    <div className="tab on">
      <input className="stock-search" placeholder="🔍 ストックを検索" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="places" style={{ marginTop: 10, gridTemplateColumns: "repeat(5,1fr)" }}>
        {places.map(([k, e, l]) => {
          const g = items.filter((i) => k === "all" || i.store === k);
          const u = g.filter(isUrgent).length;
          return (
            <button key={k} className={"place" + (place === k ? " on" : "")} onClick={() => setPlace(k)}>
              {u > 0 && <span className="dot">{u}</span>}
              <div className="e">{e}</div><div className="n">{g.length}</div><div className="l">{l}</div>
            </button>
          );
        })}
      </div>
      <div className="catbar">
        {[{ id: "all", name: "すべて", icon: "" }, ...cats].filter((c) => c.id === "all" || cnt(c.id)).map((c) => (
          <button key={c.id} className={"cat" + (curCat === c.id ? " on" : "")} onClick={() => setCat(c.id)}>
            {c.icon} {c.name}<small>{cnt(c.id)}</small>
          </button>
        ))}
      </div>

      {!list.length ? (
        <div className="empty"><span className="e">🧺</span>{items.length ? "該当する食品はありません" : "まだ何もありません。登録タブから追加しましょう"}</div>
      ) : GROUPS.map(([k, label, color]) => {
        const g = list.filter((i) => status(i) === k);
        if (!g.length) return null;
        return (
          <div key={k}>
            <div className="group-h"><span className="dotc" style={{ background: color }} />{label}<small>{g.length}</small></div>
            <div className="list">
              {g.map((i) => {
                const [b, s] = badge(i);
                return (
                  <button key={i.id} className="item" onClick={() => onDetail(i)}>
                    <span className="e">{emojiOf(i, cats)}</span>
                    <span className="body">
                      <span className="nm"><span>{i.name}</span>{i.opened && <span className="tag opened">開封済</span>}</span>
                      <span className="meta" style={{ display: "block" }}>
                        {SI[i.store]} {S[i.store]} · {i.qty}{i.unit}{i.memo ? " · " + i.memo : ""}
                      </span>
                    </span>
                    <span className={"badge " + status(i)}><b>{b}</b><small>{s}</small></span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
      <div style={{ textAlign: "center", marginTop: 24 }}>
        <button className="chip" onClick={onEditCats}>🏷️ カテゴリを編集</button>
      </div>
    </div>
  );
}
