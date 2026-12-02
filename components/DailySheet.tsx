"use client";
import { withIcons } from "@/lib/icons";
import Tx from "./Tx";

import Sheet from "./Sheet";
import PlacePicker from "./PlacePicker";
import { dailyCat } from "@/lib/daily";
import { catIcon, diffDays, emojiOf, fmtQty, md, spareCount, status } from "@/lib/logic";
import PackControls from "./PackControls";
import Ico from "./Ico";
import type { Item } from "@/lib/types";

/** 日用品の詳細(数・置き場所・残りわずか) */
export default function DailySheet({ item, places, onClose, onQty, onLowQty, onDone, onLow, onPlace, onAddPlace, onEdit, onDelete }: {
  item: Item | null; places: string[]; onClose: () => void;
  onQty: (i: Item, n: number) => void; onLowQty: (i: Item, n: number | null) => void; onDone: (i: Item) => void; onLow: (i: Item) => void;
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
          <div className="big-emoji"><Ico h={emojiOf(i, [], 44)} /></div>
          <div>
            <div className="nm">{i.name}</div>
            <div className="meta"><Ico h={catIcon(c, 14)} /> {c.name}{i.memo ? " · " + i.memo : ""}</div>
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
        <PackControls i={i} onQty={onQty} onLowQty={onLowQty} />
        <div className="block">
          <b style={{ fontSize: 14 }}><Ico h={withIcons("📍", 18)} /> 置き場所</b>
          <PlacePicker places={places} value={i.place ?? ""} onChange={(v) => onPlace(i, v)} onAdd={onAddPlace} />
        </div>
        <div className="actions">
          <button className={"act low full" + (i.low_at ? " on" : "")} onClick={() => onLow(i)}>
            <Tx s={i.low_at ? "🛒 残りわずか(タップで解除)" : "🛒 そろそろなくなる"} />
            {!i.low_at && sp > 0 && <small>予備{sp}{i.unit}あり</small>}
          </button>
          <button className="act primary" onClick={() => onDone(i)}>✓ 使い切った</button>
          <button className="act" onClick={() => onEdit(i)}><Ico h={withIcons("✏️", 18)} /> 編集</button>
        </div>
        <button className="del" onClick={() => onDelete(i)}>削除する</button>
      </>
    );
  }
  return <Sheet open={Boolean(item)} onClose={onClose}>{body}</Sheet>;
}
