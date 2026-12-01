"use client";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";

import { useEffect, useState } from "react";
import Sheet from "./Sheet";
import { defaultCookAction, emojiOf, recipeIcon, findStock, fmtQty, type AnyRecipe } from "@/lib/logic";
import type { Category, CookAction, Item } from "@/lib/types";

export type CookChange = { item: Item; action: CookAction };

const ACTIONS: [CookAction, string][] = [["one", "−1"], ["half", "−½"], ["all", "使い切り"], ["keep", "そのまま"]];

/** 「作った!」:レシピで使った食材をまとめて減らす */
export default function CookSheet({ recipe, items, cats, onClose, onApply }: {
  recipe: AnyRecipe | null; items: Item[]; cats: Category[];
  onClose: () => void; onApply: (r: AnyRecipe, changes: CookChange[]) => void;
}) {
  const [acts, setActs] = useState<Record<string, CookAction>>({});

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
    setActs(init);
  }, [recipe]); // eslint-disable-line react-hooks/exhaustive-deps

  const changes = rows.filter((r) => r.item && acts[r.item.id] && acts[r.item.id] !== "keep")
    .map((r) => ({ item: r.item!, action: acts[r.item!.id] }));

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
