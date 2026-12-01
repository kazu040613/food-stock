"use client";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";

import { useEffect, useState } from "react";
import Sheet from "./Sheet";
import { defaultCookAction, emojiOf, recipeIcon, findStock, fmtQty, type AnyRecipe } from "@/lib/logic";
import type { Category, CookAction, Item } from "@/lib/types";

export type CookChange = { item: Item; action: CookAction; amount?: number; low?: boolean };

const ACTIONS: [CookAction, string][] = [["one", "−1"], ["half", "−½"], ["custom", "量"], ["all", "使い切り"], ["keep", "そのまま"]];
/** 少しずつ使うもの(調味料・お米など)は、使う量の候補を小さめに */
const QUICK: [number, string][] = [[0.1, "少し"], [0.25, "¼"], [0.5, "½"]];
const r2 = (n: number) => Math.round(n * 100) / 100;

/** 「作った!」:レシピで使った食材をまとめて減らす */
export default function CookSheet({ recipe, items, cats, onClose, onApply }: {
  recipe: AnyRecipe | null; items: Item[]; cats: Category[];
  onClose: () => void; onApply: (r: AnyRecipe, changes: CookChange[]) => void;
}) {
  const [acts, setActs] = useState<Record<string, CookAction>>({});
  const [amts, setAmts] = useState<Record<string, number>>({});   // 量を入力したときの使った量
  const [lows, setLows] = useState<Record<string, boolean>>({});  // 残りわずかの印を付ける

  // 材料ごとに、ストックの食品を1つ対応させる(同じ食品が2回出ないように)
  const rows: { ing: string; required: boolean; item?: Item }[] = [];
  if (recipe) {
    const used = new Set<string>();
    const add = (ing: string, required: boolean) => {
      const item = findStock(ing, items.filter((i) => !used.has(i.id)));
      if (item) used.add(item.id);
      rows.push({ ing: ing.split("|")[0], required, item });
    };
    recipe.need.forEach((g) => add(g, true));
    recipe.opt.forEach((g) => add(g, false));
  }

  useEffect(() => {
    if (!recipe) return;
    const init: Record<string, CookAction> = {};
    rows.forEach((r) => { if (r.item) init[r.item.id] = defaultCookAction(r.item); });
    setActs(init); setAmts({}); setLows({});
  }, [recipe]); // eslint-disable-line react-hooks/exhaustive-deps

  const amtOf = (it: Item) => amts[it.id] ?? (it.unit === "kg" ? 0.3 : 0.1);
  const changes: CookChange[] = rows.filter((r) => r.item).map((r) => {
    const it = r.item!, a = acts[it.id] ?? "keep";
    return { item: it, action: a, amount: a === "custom" ? Math.min(it.qty, amtOf(it)) : undefined, low: Boolean(lows[it.id]) && !it.low_at };
  }).filter((c) => c.action !== "keep" || c.low);
  const setAmt = (it: Item, n: number) => setAmts((x) => ({ ...x, [it.id]: Math.max(0.05, Math.min(it.qty, r2(n))) }));

  return (
    <Sheet open={Boolean(recipe)} onClose={onClose}>
      {recipe && (
        <>
          <div className="sheet-head">
            <div className="big-emoji"><Ico h={recipeIcon(recipe, 44)} /></div>
            <div>
              <div className="nm">{recipe.n}を作った!</div>
              <div className="meta">使った食材の減らし方を選んでください</div>
            </div>
          </div>
          <div className="cook-list">
            {rows.map((r, idx) => (
              <div key={r.ing + idx} className={"cook-row" + (r.item ? "" : " none")}>
                <div className="cook-name">
                  <span className="e">{r.item ? <Ico h={emojiOf(r.item, cats, 24)} /> : "・"}</span>
                  <div>
                    <b>{r.item ? r.item.name : r.ing}</b>
                    <small>{r.item ? `残り ${fmtQty(r.item.qty)}${r.item.unit}` : "ストックになし"}{r.required ? "" : "・あれば"}</small>
                  </div>
                </div>
                {r.item && (
                  <div className="cook-acts">
                    {ACTIONS.map(([a, label]) => (
                      <button key={a} className={acts[r.item!.id] === a ? "on " + a : ""}
                        onClick={() => setActs((x) => ({ ...x, [r.item!.id]: a }))}>{label}</button>
                    ))}
                  </div>
                )}
                {r.item && acts[r.item.id] === "custom" && (() => {
                  const it = r.item!, v = Math.min(it.qty, amtOf(it)), step = it.unit === "kg" ? 0.1 : 0.05;
                  return (
                    <div className="cook-amt">
                      <span>使った量</span>
                      <div className="stepper">
                        <button onClick={() => setAmt(it, v - step)}>−</button>
                        <input type="number" inputMode="decimal" step={step} min={0} max={it.qty} value={v}
                          onChange={(e) => setAmt(it, Number(e.target.value) || 0)} />
                        <span className="unit">{it.unit}</span>
                        <button onClick={() => setAmt(it, v + step)}>＋</button>
                      </div>
                      <div className="cook-quick">
                        {QUICK.filter(([n]) => n <= it.qty).map(([n, l]) => (
                          <button key={n} className={v === n ? "on" : ""} onClick={() => setAmt(it, n)}>{l}</button>
                        ))}
                      </div>
                      <small>使ったあと:残り {fmtQty(r2(it.qty - v))}{it.unit}{it.unit === "kg" ? "(お米2合 ≒ 0.3kg)" : ""}</small>
                    </div>
                  );
                })()}
                {r.item && !r.item.low_at && acts[r.item.id] !== "all" && (
                  <label className="cook-low">
                    <input type="checkbox" checked={Boolean(lows[r.item.id])}
                      onChange={(e) => setLows((x) => ({ ...x, [r.item!.id]: e.target.checked }))} />
                    残りわずかにする(買い物リストへ)
                  </label>
                )}
              </div>
            ))}
          </div>
          <button className="save" onClick={() => onApply(recipe, changes)}>
            {changes.length ? `この内容で記録(${changes.length}品を更新)` : "記録する(ストックは変えない)"}
          </button>
        </>
      )}
    </Sheet>
  );
}
