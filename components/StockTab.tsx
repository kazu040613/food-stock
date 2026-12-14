"use client";
import { withIcons } from "@/lib/icons";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";

import { useEffect, useState } from "react";
import SwipeRow from "./SwipeRow";
import Tx from "./Tx";
import { placeIcon } from "@/lib/icons";
import { badge, byDeadline, catIcon, emojiOf, storeIcon, isFrozen, qtyText, isUrgent, S, SI, status, STORES } from "@/lib/logic";
import type { Category, Item, Status } from "@/lib/types";

const GROUPS: [Status, string, string][] = [
  ["expired", "期限切れ", "var(--red)"],
  ["soon", "3日以内", "var(--orange)"],
  ["week", "1週間以内", "var(--yellow)"],
  ["ok", "まだ大丈夫", "var(--accent-2)"],
];

const HINT_KEY = "food-stock-swipe-hint-done";

const NO_PLACE = "場所未設定";

export default function StockTab({ cats, items, place, setPlace, roomPlaces, roomPlace, setRoomPlace, onEditPlaces, onDetail, onEditCats, onUseOne, onFinish, onCheck }: {
  cats: Category[]; items: Item[]; place: string; setPlace: (p: string) => void;
  /** 常温の置き場所の一覧と、いま選んでいる場所(all=すべて) */
  roomPlaces: string[]; roomPlace: string; setRoomPlace: (p: string) => void; onEditPlaces: () => void;
  onDetail: (i: Item) => void; onEditCats: () => void;
  onUseOne: (i: Item) => void; onFinish: (i: Item) => void; onCheck: () => void;
}) {
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [showHint, setShowHint] = useState(false);
  useEffect(() => { try { setShowHint(!localStorage.getItem(HINT_KEY)); } catch {} }, []);
  const hintDone = () => { setShowHint(false); try { localStorage.setItem(HINT_KEY, "1"); } catch {} };

  // 常温の中の置き場所(一覧にない場所の物は「場所未設定」にまとめる)
  const placeOf = (i: Item) => (i.place && roomPlaces.includes(i.place) ? i.place : NO_PLACE);
  const rooms = items.filter((i) => i.store === "room");
  const roomTabs = [...roomPlaces, ...(rooms.some((i) => placeOf(i) === NO_PLACE) ? [NO_PLACE] : [])];
  const showRooms = place === "room" && roomPlaces.length > 0;
  const curRoom = showRooms && roomTabs.includes(roomPlace) ? roomPlace : "all";
  const inPlace = items.filter((i) => (place === "all" || i.store === place) && (curRoom === "all" || placeOf(i) === curRoom));
  const cnt = (id: string) => inPlace.filter((i) => id === "all" || i.cat === id).length;
  const curCat = cat !== "all" && !cnt(cat) ? "all" : cat;
  let list = inPlace.filter((i) => curCat === "all" || i.cat === curCat);
  if (q) { const s = q.toLowerCase(); list = list.filter((i) => (i.name + i.memo).toLowerCase().includes(s)); }
  list = [...list].sort(byDeadline);

  const places: [string, string, string][] = [["all", iconSvg("tab_stock", 26), "すべて"], ...STORES.map((k) => [k, storeIcon(k, 26), S[k]] as [string, string, string])];

  return (
    <div className="tab on">
      <div className="row">
        <input className="stock-search" style={{ flex: 1 }} placeholder="ストックを検索" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="check-btn" onClick={onCheck}><Ico h={withIcons("🧹", 18)} /> 確認</button>
      </div>
      <div className="places" style={{ marginTop: 10, gridTemplateColumns: "repeat(5,1fr)" }}>
        {places.map(([k, e, l]) => {
          const g = items.filter((i) => k === "all" || i.store === k);
          const u = g.filter(isUrgent).length;
          return (
            <button key={k} className={"place" + (place === k ? " on" : "")} onClick={() => setPlace(k)}>
              {u > 0 && <span className="dot">{u}</span>}
              <div className="e"><Ico h={e} /></div><div className="n">{g.length}</div><div className="l">{l}</div>
            </button>
          );
        })}
      </div>
      {place === "room" && (
        <div className="room-bar">
          {showRooms && [["all", "すべて"], ...roomTabs.map((x) => [x, x])].map(([k, l]) => (
            <button key={k} className={"chip" + (curRoom === k ? " on" : "")} onClick={() => setRoomPlace(k)}>
              {k !== "all" && <Ico h={k === NO_PLACE ? iconSvg("box", 18) : placeIcon(k, 18)} />}{l}
              <small>{k === "all" ? rooms.length : rooms.filter((i) => placeOf(i) === k).length}</small>
            </button>
          ))}
          <button className="chip room-edit" onClick={onEditPlaces}>
            <Ico h={withIcons("📍", 16)} />{showRooms ? "編集" : "パントリー・食器棚など、置き場所を作る"}
          </button>
        </div>
      )}
      <div className="catbar">
        {[{ id: "all", name: "すべて", icon: "" }, ...cats].filter((c) => c.id === "all" || cnt(c.id)).map((c) => (
          <button key={c.id} className={"cat" + (curCat === c.id ? " on" : "")} onClick={() => setCat(c.id)}>
            {c.id !== "all" && <Ico h={catIcon(c, 16)} />} {c.name}<small>{cnt(c.id)}</small>
          </button>
        ))}
      </div>

      {showHint && list.length > 0 && (
        <div className="swipe-hint">
          <span>右にスワイプ →<b>−1</b>(2個以上のとき) / ← 左で<b>使い切った</b></span>
          <button onClick={hintDone} aria-label="閉じる">OK</button>
        </div>
      )}

      {!list.length ? (
        <div className="empty"><span className="e">🧺</span>{items.length ? "該当する食品はありません" : "まだ何もありません。ホームのバーコードか食品名から登録しましょう"}</div>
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
                  <SwipeRow key={i.id}
                    rightLabel="−1" leftLabel="✓ 使い切った" allowRight={i.qty > 1}
                    onRight={() => { hintDone(); onUseOne(i); }} onLeft={() => { hintDone(); onFinish(i); }}>
                  <button className="item" onClick={() => onDetail(i)}>
                    <span className="e"><Ico h={emojiOf(i, cats, 30)} /></span>
                    <span className="body">
                      <span className="nm"><span>{i.name}</span>
                        {isFrozen(i) ? <span className="tag frozen"><Ico h={withIcons("❄️", 18)} />冷凍</span>
                          : i.thawed_at ? <span className="tag thawed">解凍済</span>
                          : i.opened && <span className="tag opened">開封済</span>}
                        {i.low_at && <span className="tag low"><Ico h={withIcons("🛒", 18)} /></span>}</span>
                      <span className="meta" style={{ display: "block" }}>
                        <Ico h={storeIcon(i.store, 14)} /> {S[i.store]}{i.store === "room" && i.place && curRoom === "all" ? <Tx s={` 📍${i.place}`} size={13} /> : null} · {qtyText(i)}{i.memo ? " · " + i.memo : ""}
                      </span>
                    </span>
                    <span className={"badge " + (isFrozen(i) && status(i) === "ok" ? "frozen" : status(i))}><b>{b}</b><small>{s}</small></span>
                  </button>
                  </SwipeRow>
                );
              })}
            </div>
          </div>
        );
      })}
      <div className="adv" style={{ textAlign: "center", marginTop: 24 }}>
        <button className="chip" onClick={onEditCats}><Ico h={withIcons("🏷️", 18)} /> カテゴリを編集</button>
      </div>
    </div>
  );
}
