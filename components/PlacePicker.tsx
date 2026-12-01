"use client";

import { useState } from "react";
import { PLACE_EXAMPLES } from "@/lib/daily";
import { placeIcon } from "@/lib/icons";
import Ico from "./Ico";

/** 日用品の置き場所を選ぶ(家族で作った場所+その場で追加) */
export default function PlacePicker({ places, value, onChange, onAdd }: {
  places: string[]; value: string; onChange: (v: string) => void; onAdd: (name: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const add = (v = name) => {
    const n = v.trim();
    if (!n) return;
    if (!places.includes(n)) onAdd(n);
    onChange(n);
    setName(""); setAdding(false);
  };
  const examples = PLACE_EXAMPLES.filter((x) => !places.includes(x));

  return (
    <>
      <div className="chips" style={{ marginTop: 6 }}>
        {places.map((pl) => (
          <button key={pl} className={"chip" + (value === pl ? " on" : "")} onClick={() => onChange(value === pl ? "" : pl)}><Ico h={placeIcon(pl, 20)} />{pl}</button>
        ))}
        {!adding && <button className="chip" onClick={() => setAdding(true)}>＋ 場所を作る</button>}
      </div>
      {!places.length && !adding && <div className="hint">まだ置き場所がありません。「＋ 場所を作る」で家の場所を登録できます(なくても登録できます)</div>}
      {adding && (
        <>
          <div className="row" style={{ marginTop: 8 }}>
            <input className="shop-input" style={{ flex: 1 }} autoFocus placeholder="例:洗面所の下の棚" value={name}
              onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") add(); }} />
            <button className="shop-add-btn" onClick={() => add()} disabled={!name.trim()}>作る</button>
          </div>
          {examples.length > 0 && (
            <div className="chips" style={{ marginTop: 6 }}>
              {examples.map((x) => <button key={x} className="chip" onClick={() => add(x)}><Ico h={placeIcon(x, 20)} />{x}</button>)}
              <button className="chip" onClick={() => { setAdding(false); setName(""); }}>やめる</button>
            </div>
          )}
        </>
      )}
    </>
  );
}
