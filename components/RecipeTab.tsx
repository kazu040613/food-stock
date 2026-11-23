"use client";

import { isHot, scoreRecipes, type ScoredRecipe } from "@/lib/logic";
import type { Item } from "@/lib/types";

function Card({ x }: { x: ScoredRecipe }) {
  return (
    <div className="recipe">
      <span className="e">{x.r.e}</span>
      <div style={{ flex: 1 }}>
        <div className="t">{x.r.n}</div>
        {x.hot.length > 0 && <div className="flag">⏰ 期限が近い {x.hot.map((h) => h.name).join("・")} を使える</div>}
        <div className="ings">
          {x.all.map((a) => <span key={a.id} className={"ing" + (isHot(a) ? " hot" : "")}>{a.name}</span>)}
          {x.miss.map((m) => <span key={m} className="ing miss">＋{m}</span>)}
        </div>
        <a href={`https://cookpad.com/jp/search/${encodeURIComponent(x.r.n)}`} target="_blank" rel="noopener noreferrer">レシピを探す ›</a>
      </div>
    </div>
  );
}

export default function RecipeTab({ items }: { items: Item[] }) {
  const list = scoreRecipes(items);
  const ready = list.filter((x) => !x.miss.length);
  const one = list.filter((x) => x.miss.length);
  return (
    <div className="tab on">
      <div className="h2" style={{ marginTop: 4 }}>🍳 今あるもので作れそう <span className="sub">期限が近い食材を優先</span></div>
      {!list.length ? (
        <div className="empty"><span className="e">🍳</span>食材を登録するとおすすめが出ます</div>
      ) : (
        <div className="rlist">
          {ready.length ? ready.map((x) => <Card key={x.r.n} x={x} />) : <div className="calm">今すぐ作れるものはまだありません</div>}
          {one.length > 0 && <div className="h2">あと1品で作れる</div>}
          {one.slice(0, 6).map((x) => <Card key={x.r.n} x={x} />)}
        </div>
      )}
    </div>
  );
}
