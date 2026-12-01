"use client";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";

import { useEffect, useState } from "react";
import Sheet from "./Sheet";
import { supabase } from "@/lib/supabase";
import { defaultCookAction, emojiOf, recipeIcon, findStock, fmtQty, type AnyRecipe } from "@/lib/logic";
import type { Category, CookAction, Item } from "@/lib/types";

export type CookChange = { item: Item; action: CookAction; low?: boolean };

const ACTIONS: [CookAction, string][] = [["one", "−1"], ["half", "−½"], ["all", "使い切り"], ["keep", "そのまま"]];
/** 分量メモの候補 */
const AMOUNT_HINTS = ["少々", "小さじ1", "大さじ1", "大さじ2", "1/2本", "1個"];

/** 「作った!」:レシピで使った食材をまとめて減らす */
export default function CookSheet({ recipe, items, cats, householdId, onClose, onApply }: {
  recipe: AnyRecipe | null; items: Item[]; cats: Category[]; householdId: string;
  onClose: () => void; onApply: (r: AnyRecipe, changes: CookChange[], amounts: Record<string, string>) => void;
}) {
  const [acts, setActs] = useState<Record<string, CookAction>>({});
  const [memo, setMemo] = useState<Record<string, string>>({});     // 材料名 → 分量のメモ
  const [editing, setEditing] = useState<string | null>(null);      // 分量を書いている材料
  const [lastAt, setLastAt] = useState<string | null>(null);        // 前回作った日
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
    setActs(init); setMemo({}); setLows({}); setEditing(null); setLastAt(null);
    // 前回の分量メモを読み込む
    supabase.from("cook_logs").select("amounts,created_at").eq("household_id", householdId).eq("recipe", recipe.n)
      .order("created_at", { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => { if (data) { setMemo((data.amounts ?? {}) as Record<string, string>); setLastAt(data.created_at as string); } });
  }, [recipe]); // eslint-disable-line react-hooks/exhaustive-deps

  const changes: CookChange[] = rows.filter((r) => r.item).map((r) => {
    const it = r.item!, a = acts[it.id] ?? "keep";
    return { item: it, action: a, low: Boolean(lows[it.id]) && !it.low_at };
  }).filter((c) => c.action !== "keep" || c.low);
  const amounts = Object.fromEntries(Object.entries(memo).map(([k, v]) => [k, v.trim()]).filter(([, v]) => v));

  return (
    <Sheet open={Boolean(recipe)} onClose={onClose}>
      {recipe && (
        <>
          <div className="sheet-head">
            <div className="big-emoji"><Ico h={recipeIcon(recipe, 44)} /></div>
            <div>
              <div className="nm">{recipe.n}を作った!</div>
              <div className="meta">使った食材の減らし方を選んでください{lastAt ? `(前回 ${new Date(lastAt).getMonth() + 1}/${new Date(lastAt).getDate()} の分量を出しています)` : ""}</div>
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
                {(() => {
                  const v = memo[r.ing] ?? "";
                  if (editing === r.ing) return (
                    <div className="cook-memo-edit">
                      <input autoFocus value={v} placeholder="分量(例:大さじ2)"
                        onChange={(e) => setMemo((x) => ({ ...x, [r.ing]: e.target.value }))}
                        onKeyDown={(e) => { if (e.key === "Enter") setEditing(null); }} />
                      <button onClick={() => setEditing(null)}>OK</button>
                      <div className="cook-quick">
                        {AMOUNT_HINTS.map((h) => <button key={h} onClick={() => { setMemo((x) => ({ ...x, [r.ing]: h })); setEditing(null); }}>{h}</button>)}
                      </div>
                    </div>
                  );
                  return (
                    <button className={"cook-memo" + (v ? " has" : "")} onClick={() => setEditing(r.ing)}>
                      <Ico h={iconSvg("pencil", 14)} /> {v ? `分量:${v}` : "使った分量を書く"}
                    </button>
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
          <button className="save" onClick={() => onApply(recipe, changes, amounts)}>
            {changes.length ? `この内容で記録(${changes.length}品を更新)` : "記録する(ストックは変えない)"}
          </button>
        </>
      )}
    </Sheet>
  );
}
