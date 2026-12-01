"use client";
import Tx from "./Tx";
import { withIcons } from "@/lib/icons";

import { useState } from "react";
import SwipeRow from "./SwipeRow";
import { DAILY_CATS, dailyCat } from "@/lib/daily";
import { badge, catIcon, emojiOf, qtyText, status } from "@/lib/logic";
import Ico from "./Ico";
import type { Item } from "@/lib/types";

const NO_PLACE = "場所未設定";

export default function DailyStockTab({ items, places, onDetail, onUseOne, onFinish, onEditPlaces }: {
  items: Item[]; places: string[];
  onDetail: (i: Item) => void; onUseOne: (i: Item) => void; onFinish: (i: Item) => void; onEditPlaces: () => void;
}) {
  const [by, setBy] = useState<"place" | "cat">("place");
  const [q, setQ] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);

  let list = [...items].sort((a, b) => a.name.localeCompare(b.name, "ja"));
  if (q) { const s = q.toLowerCase(); list = list.filter((i) => (i.name + i.memo + (i.place ?? "")).toLowerCase().includes(s)); }
  if (onlyLow) list = list.filter((i) => i.low_at);
  const lowCount = items.filter((i) => i.low_at).length;

  const groups: { key: string; label: React.ReactNode; rows: Item[] }[] = by === "place"
    ? [...places, NO_PLACE, ...[...new Set(items.map((i) => i.place).filter((x): x is string => Boolean(x) && !places.includes(x!)))]]
        .map((pl) => ({ key: pl, label: <><Ico h={withIcons("📍", 18)} /> {pl}</>, rows: list.filter((i) => (i.place || NO_PLACE) === pl) }))
    : DAILY_CATS.map((c) => ({ key: c.id, label: <><Ico h={catIcon(c, 18)} /> {c.name}</>, rows: list.filter((i) => (DAILY_CATS.some((x) => x.id === i.cat) ? i.cat : "d_other") === c.id) }));

  return (
    <div className="tab on">
      <input className="stock-search" style={{ width: "100%" }} placeholder="日用品を検索" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="row" style={{ marginTop: 10, gap: 8 }}>
        <div className="seg" style={{ marginLeft: 0 }}>
          <button className={by === "place" ? "on" : ""} onClick={() => setBy("place")}>場所ごと</button>
          <button className={by === "cat" ? "on" : ""} onClick={() => setBy("cat")}>種類ごと</button>
        </div>
        {lowCount > 0 && (
          <button className={"chip" + (onlyLow ? " on" : "")} style={{ marginLeft: "auto" }} onClick={() => setOnlyLow(!onlyLow)}>
            <Ico h={withIcons("🛒", 18)} /> 残りわずか {lowCount}
          </button>
        )}
      </div>

      {!list.length ? (
        <div className="empty"><span className="e">🧻</span>{items.length ? "該当する日用品はありません" : "まだ何もありません。登録タブから追加しましょう"}</div>
      ) : groups.map((g) => {
        if (!g.rows.length) return null;
        return (
          <div key={g.key}>
            <div className="group-h">{g.label}<small>{g.rows.length}</small></div>
            <div className="list">
              {g.rows.map((i) => {
                const exp = i.type !== "none";
                const [b, s] = exp ? badge(i) : ["", ""];
                return (
                  <SwipeRow key={i.id} rightLabel="−1" leftLabel="✓ 使い切った" allowRight={i.qty > 1}
                    onRight={() => onUseOne(i)} onLeft={() => onFinish(i)}>
                    <button className="item" onClick={() => onDetail(i)}>
                      <span className="e"><Ico h={emojiOf(i, [], 30)} /></span>
                      <span className="body">
                        <span className="nm"><span>{i.name}</span>{i.low_at && <span className="tag low"><Ico h={withIcons("🛒", 18)} /></span>}</span>
                        <span className="meta" style={{ display: "block" }}>
                          <Tx s={by === "cat" && i.place ? `📍${i.place} · ` : ""} size={14} />{qtyText(i)}{i.memo ? " · " + i.memo : ""}
                        </span>
                      </span>
                      {exp && <span className={"badge " + status(i)}><b>{b}</b><small>{s}</small></span>}
                    </button>
                  </SwipeRow>
                );
              })}
            </div>
          </div>
        );
      })}
      <div style={{ textAlign: "center", marginTop: 24 }}>
        <button className="chip" onClick={onEditPlaces}><Ico h={withIcons("📍", 18)} /> 置き場所を編集</button>
      </div>
    </div>
  );
}
