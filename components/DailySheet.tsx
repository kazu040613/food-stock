"use client";

import Sheet from "./Sheet";
import PlacePicker from "./PlacePicker";
import { dailyCat } from "@/lib/daily";
import { diffDays, fmtQty, md, spareCount, status } from "@/lib/logic";
import type { Item } from "@/lib/types";

/** 日用品の詳細(数・置き場所・残りわずか) */
export default function DailySheet({ item, places, onClose, onQty, onDone, onLow, onPlace, onAddPlace, onEdit, onDelete }: {
  item: Item | null; places: string[]; onClose: () => void;
  onQty: (i: Item, n: number) => void; onDone: (i: Item) => void; onLow: (i: Item) => void;
  onPlace: (i: Item, place: string) => void; onAddPlace: (name: string) => void;
  onEdit: (i: Item) => void; onDelete: (i: Item) => void;
}) {
  const i = item;
  let body: React.ReactNode = null;
  if (i) {
    const c = dailyCat(i.cat);
    const sp = spareCount(i);
    const exp = i.type !== "none";
    const d = exp ? diffDays(i.date) : 0;
    body = (
      <>
        <div className="sheet-head">
          <div className="big-emoji">{c.icon}</div>
          <div>
            <div className="nm">{i.name}</div>
            <div className="meta">{c.icon} {c.name}{i.memo ? " · " + i.memo : ""}</div>
          </div>
        </div>
        {exp && (
          <div className={"dl " + status(i)}>
            <b>{d < 0 ? `期限を${-d}日すぎています` : d === 0 ? "今日が期限" : `期限まであと${d}日`}</b>
            <div className="r">期限 {md(i.date)}</div>
          </div>
        )}
        <div className="block row">
          <b style={{ fontSize: 14 }}>残り{sp > 0 && <small className="spare-note">(うち予備{sp})</small>}</b>
          <div className="stepper" style={{ marginLeft: "auto" }}>
            <button onClick={() => onQty(i, Math.round((i.qty - 1) * 100) / 100)}>−</button>
            <span className="qty-v">{fmtQty(i.qty)}</span>
            <span className="unit">{i.unit}</span>
            <button onClick={() => onQty(i, Math.round((i.qty + 1) * 100) / 100)}>＋</button>
          </div>
        </div>
        <div className="block">
          <b style={{ fontSize: 14 }}>📍 置き場所</b>
          <PlacePicker places={places} value={i.place ?? ""} onChange={(v) => onPlace(i, v)} onAdd={onAddPlace} />
        </div>
        <div className="actions">
          <button className={"act low full" + (i.low_at ? " on" : "")} onClick={() => onLow(i)}>
            {i.low_at ? "🛒 残りわずか(タップで解除)" : "🛒 そろそろなくなる"}
            {!i.low_at && sp > 0 && <small>予備{sp}{i.unit}あり</small>}
          </button>
          <button className="act primary" onClick={() => onDone(i)}>✓ 使い切った</button>
          <button className="act" onClick={() => onEdit(i)}>✏️ 編集</button>
        </div>
        <button className="del" onClick={() => onDelete(i)}>削除する</button>
      </>
    );
  }
  return <Sheet open={Boolean(item)} onClose={onClose}>{body}</Sheet>;
}
