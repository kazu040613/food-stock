"use client";

import { useEffect, useState } from "react";
import Sheet from "./Sheet";
import Ico from "./Ico";
import { placeColor, placeIcon, withIcons } from "@/lib/icons";
import { PLACE_EXAMPLES } from "@/lib/daily";
import type { Item } from "@/lib/types";

type Row = { old: string | null; name: string };

/** 日用品の置き場所を編集する画面(名前の変更・並べ替え・追加・削除) */
export default function PlacesSheet({ open, places, items, onClose, onSave }: {
  open: boolean; places: string[]; items: Item[]; onClose: () => void;
  onSave: (next: string[], renames: [string, string][], removed: string[]) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => { if (open) setRows(places.map((n) => ({ old: n, name: n }))); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const count = (pl: string | null) => (pl ? items.filter((i) => i.place === pl).length : 0);
  const move = (n: number, d: number) => {
    const m = n + d;
    if (m < 0 || m >= rows.length) return;
    const next = [...rows];
    [next[n], next[m]] = [next[m], next[n]];
    setRows(next);
  };
  const examples = PLACE_EXAMPLES.filter((x) => !rows.some((r) => r.name.trim() === x));
  const removed = places.filter((o) => !rows.some((r) => r.old === o));
  const moving = removed.reduce((s, o) => s + count(o), 0);

  const save = () => {
    const clean = rows.map((r) => ({ ...r, name: r.name.trim() })).filter((r) => r.name);
    const next = [...new Set(clean.map((r) => r.name))];
    const renames = clean.filter((r) => r.old && r.old !== r.name).map((r) => [r.old!, r.name] as [string, string]);
    const gone = places.filter((o) => !clean.some((r) => r.old === o));
    onSave(next, renames, gone);
  };

  return (
    <Sheet open={open} onClose={onClose}>
      <div className="nm" style={{ fontSize: 18, fontWeight: 900 }}><Ico h={withIcons("📍", 22)} /> 置き場所を編集</div>
      <p className="hint" style={{ marginTop: 4 }}>絵は名前から自動で決まります。名前を変えると、そこにある日用品もいっしょに変わります</p>

      <div className="place-edit">
        {!rows.length && <div className="note" style={{ marginTop: 0 }}>まだ置き場所がありません。下の「＋ 追加」から作れます</div>}
        {rows.map((r, n) => (
          <div key={n} className="place-row">
            <div className="place-move">
              <button onClick={() => move(n, -1)} disabled={n === 0} aria-label="上へ">▲</button>
              <button onClick={() => move(n, 1)} disabled={n === rows.length - 1} aria-label="下へ">▼</button>
            </div>
            <span className="folder-ic xs" style={{ background: placeColor(r.name.trim() || "?") + "55" }}><Ico h={placeIcon(r.name.trim() || "?", 26)} /></span>
            <input value={r.name} placeholder="例:洗面所の下の棚"
              onChange={(e) => setRows(rows.map((y, j) => (j === n ? { ...y, name: e.target.value } : y)))} />
            <small>{count(r.old)}品</small>
            <button className="place-del" onClick={() => setRows(rows.filter((_, j) => j !== n))} aria-label="削除">✕</button>
          </div>
        ))}
      </div>

      <div className="chips" style={{ marginTop: 10 }}>
        <button className="chip" onClick={() => setRows([...rows, { old: null, name: "" }])}>＋ 追加</button>
        {examples.map((x) => <button key={x} className="chip" onClick={() => setRows([...rows, { old: null, name: x }])}><Ico h={placeIcon(x, 20)} />{x}</button>)}
      </div>

      {moving > 0 && <div className="hint" style={{ color: "var(--red)" }}>消した場所にある{moving}品は「場所未設定」になります</div>}

      <div className="actions">
        <button className="act" onClick={onClose}>やめる</button>
        <button className="act primary" onClick={save}>保存</button>
      </div>
    </Sheet>
  );
}
