"use client";
import { useEffect, useState } from "react";
import type { Item } from "@/lib/types";

/** 詳しい画面の「1箱使った/1箱足した」と「残り◯で買い物リストへ」 */
export default function PackControls({ i, onQty, onLowQty, part = "all" }: {
  i: Item; onQty: (i: Item, n: number) => void; onLowQty: (i: Item, n: number | null) => void;
  /** pack:箱の「使った/買い足した」だけ、low:「残り◯で買い物リストへ」だけ */
  part?: "all" | "pack" | "low";
}) {
  const [low, setLow] = useState(i.low_qty != null ? String(i.low_qty) : "");
  useEffect(() => { setLow(i.low_qty != null ? String(i.low_qty) : ""); }, [i.id, i.low_qty]);
  const commit = () => {
    const v = low.trim() === "" || isNaN(Number(low)) ? null : Math.max(0, Number(low));
    if (v !== (i.low_qty ?? null)) onLowQty(i, v);
  };
  const size = i.pack_size ?? 0, pu = i.pack_unit || "箱";
  if (part === "pack" && size < 2) return null;
  return (
    <div className={part === "low" ? "pack-ctl low-only" : "block pack-ctl"}>
      {part !== "low" && size >= 2 && (
        <>
          <div className="pack-info">{size}{i.unit}入りの{pu}で管理しています</div>
          <div className="pack-btns">
            <button disabled={i.qty < size} onClick={() => onQty(i, Math.max(0, Math.round((i.qty - size) * 100) / 100))}>1{pu}使った(−{size}{i.unit})</button>
            <button onClick={() => onQty(i, Math.round((i.qty + size) * 100) / 100)}>1{pu}買い足した(＋{size}{i.unit})</button>
          </div>
        </>
      )}
      {part !== "pack" && <label className="pack-low">
        <span>残り</span>
        <input type="number" min={0} inputMode="numeric" value={low} placeholder="—"
          onChange={(e) => setLow(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} />
        <span>{i.unit}になったら、自動で入れる</span>
      </label>}
    </div>
  );
}
