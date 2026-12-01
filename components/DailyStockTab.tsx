"use client";

import { useState } from "react";
import SwipeRow from "./SwipeRow";
import Ico from "./Ico";
import Tx from "./Tx";
import { DAILY_CATS } from "@/lib/daily";
import { iconSvg, placeColor, placeIcon, withIcons } from "@/lib/icons";
import { badge, catIcon, emojiOf, qtyText, status } from "@/lib/logic";
import type { Item } from "@/lib/types";

export const NO_PLACE = "場所未設定";

/**
 * 日用品のストック。置き場所をフォルダーのように開いて見る。
 * folder が null のときは場所の一覧、場所名のときはその中身。
 */
export default function DailyStockTab({ items, places, folder, setFolder, onDetail, onUseOne, onFinish, onEditPlaces, onAddHere }: {
  items: Item[]; places: string[]; folder: string | null; setFolder: (f: string | null) => void;
  onDetail: (i: Item) => void; onUseOne: (i: Item) => void; onFinish: (i: Item) => void;
  onEditPlaces: () => void; onAddHere: (place: string) => void;
}) {
  const [q, setQ] = useState("");
  const [onlyLow, setOnlyLow] = useState(false);

  const placeOf = (i: Item) => (i.place && places.includes(i.place) ? i.place : NO_PLACE);
  const lowCount = items.filter((i) => i.low_at).length;
  const folders = [...places, ...(items.some((i) => placeOf(i) === NO_PLACE) ? [NO_PLACE] : [])];
  // 開いていたフォルダーが消えていたら一覧へ
  const cur = folder && folders.includes(folder) ? folder : null;

  const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, "ja");
  const searching = q.trim() !== "" || onlyLow;
  let found: Item[] = [];
  if (searching) {
    const s = q.trim().toLowerCase();
    found = items.filter((i) => (!onlyLow || i.low_at) && (!s || (i.name + i.memo + (i.place ?? "")).toLowerCase().includes(s))).sort(byName);
  }

  const row = (i: Item, showPlace: boolean) => {
    const exp = i.type !== "none";
    const [b, s] = exp ? badge(i) : ["", ""];
    return (
      <SwipeRow key={i.id} rightLabel="−1" leftLabel="✓ 使い切った" allowRight={i.qty > 1}
        onRight={() => onUseOne(i)} onLeft={() => onFinish(i)}>
        <button className="item" onClick={() => onDetail(i)}>
          <span className="e"><Ico h={emojiOf(i, [], 30)} /></span>
          <span className="body">
            <span className="nm"><span>{i.name}</span>{i.low_at && <span className="tag low"><Ico h={withIcons("🛒", 14)} /></span>}</span>
            <span className="meta" style={{ display: "block" }}>
              {showPlace && <Tx s={`📍${placeOf(i)} · `} size={13} />}{qtyText(i)}{i.memo ? " · " + i.memo : ""}
            </span>
          </span>
          {exp && <span className={"badge " + status(i)}><b>{b}</b><small>{s}</small></span>}
        </button>
      </SwipeRow>
    );
  };

  const inCur = cur ? items.filter((i) => placeOf(i) === cur) : [];

  return (
    <div className="tab on">
      <div className="row" style={{ gap: 8 }}>
        <input className="stock-search" style={{ flex: 1, minWidth: 0 }} placeholder="日用品を検索(全部の場所から)" value={q} onChange={(e) => setQ(e.target.value)} />
        {lowCount > 0 && (
          <button className={"chip" + (onlyLow ? " on" : "")} onClick={() => setOnlyLow(!onlyLow)}>
            <Ico h={withIcons("🛒", 16)} /> {lowCount}
          </button>
        )}
      </div>

      {searching ? (
        <>
          <div className="group-h">{onlyLow ? "残りわずか" : "検索結果"}<small>{found.length}</small></div>
          {found.length ? <div className="list">{found.map((i) => row(i, true))}</div>
            : <div className="empty"><span className="e"><Ico h={iconSvg("search", 44)} /></span>見つかりませんでした</div>}
        </>
      ) : cur === null ? (
        <>
          {!items.length && !places.length && (
            <div className="empty"><span className="e"><Ico h={iconSvg("folder", 48)} /></span>置き場所(フォルダー)を作って、日用品を入れていきましょう</div>
          )}
          <div className="folders">
            {folders.map((pl) => {
              const g = items.filter((i) => placeOf(i) === pl);
              const low = g.filter((i) => i.low_at).length;
              return (
                <button key={pl} className={"folder" + (pl === NO_PLACE ? " none" : "")} onClick={() => setFolder(pl)}>
                  {low > 0 && <span className="dot"><Ico h={withIcons("🛒", 12)} />{low}</span>}
                  <span className="folder-ic" style={{ background: pl === NO_PLACE ? "#ece7dd" : placeColor(pl) + "55" }}><Ico h={pl === NO_PLACE ? iconSvg("box", 40) : placeIcon(pl, 40)} /></span>
                  <b>{pl}</b>
                  <small>{g.length}品</small>
                  <span className="peek">{g.slice(0, 4).map((i) => <Ico key={i.id} h={emojiOf(i, [], 16)} />)}</span>
                </button>
              );
            })}
            <button className="folder add" onClick={onEditPlaces}>
              <span className="plus">＋</span><b>場所を作る</b><small>名前の変更・並べ替えも</small>
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="folder-head">
            <button className="back" onClick={() => setFolder(null)}>‹ 場所の一覧</button>
            <div className="ttl"><span className="folder-ic sm" style={{ background: cur === NO_PLACE ? "#ece7dd" : placeColor(cur) + "55" }}><Ico h={cur === NO_PLACE ? iconSvg("box", 30) : placeIcon(cur, 30)} /></span><b>{cur}</b><small>{inCur.length}品</small></div>
          </div>
          {!inCur.length
            ? <div className="empty"><span className="e"><Ico h={cur === NO_PLACE ? iconSvg("box", 48) : placeIcon(cur, 48)} /></span>この場所にはまだ何もありません</div>
            : DAILY_CATS.map((c) => {
              const rows = inCur.filter((i) => (DAILY_CATS.some((x) => x.id === i.cat) ? i.cat : "d_other") === c.id).sort(byName);
              if (!rows.length) return null;
              return (
                <div key={c.id}>
                  <div className="group-h"><Ico h={catIcon(c, 18)} /> {c.name}<small>{rows.length}</small></div>
                  <div className="list">{rows.map((i) => row(i, false))}</div>
                </div>
              );
            })}
          {cur !== NO_PLACE && (
            <button className="add-here" onClick={() => onAddHere(cur)}>＋ 「{cur}」に日用品を追加</button>
          )}
        </>
      )}
    </div>
  );
}
