"use client";
import Ico from "./Ico";
import { iconSvg, withIcons } from "@/lib/icons";

import { isHot, recipeIcon, scoreCustom, scoreRecipes, type AnyRecipe, type ScoredRecipe } from "@/lib/logic";
import type { HouseRecipe, Item } from "@/lib/types";

const isUrl = (s: string) => /^https?:\/\/\S+$/.test(s.trim());

function Card({ x, onCook, onEdit, onShop }: {
  x: ScoredRecipe; onCook: (r: AnyRecipe) => void; onEdit?: () => void; onShop: (name: string, recipe: string) => void;
}) {
  const memo = x.r.memo?.trim();
  return (
    <div className="recipe">
      <span className="e"><Ico h={recipeIcon(x.r, 30)} /></span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="t">{x.r.n}{x.r.custom && <span className="tag mine">わが家</span>}</div>
        {x.hot.length > 0 && <div className="flag"><Ico h={withIcons("⏰", 18)} /> 期限が近い {x.hot.map((h) => h.name).join("・")} を使える</div>}
        <div className="ings">
          {x.all.map((a) => <span key={a.id} className={"ing" + (isHot(a) ? " hot" : "")}>{a.name}</span>)}
          {x.miss.map((m) => <span key={m} className="ing miss">＋{m}</span>)}
        </div>
        {memo && !isUrl(memo) && <div className="recipe-memo">{memo}</div>}
        {x.miss.length > 0 && x.miss.length <= 2 && (
          <div className="recipe-shop">
            {x.miss.map((m) => <button key={m} onClick={() => onShop(m, x.r.n)}><Ico h={withIcons("🛒", 18)} /> {m}を買い物リストへ</button>)}
          </div>
        )}
        <div className="recipe-acts">
          <button className="cook-btn" onClick={() => onCook(x.r)}><Ico h={withIcons("🍳", 18)} /> 作った!</button>
          {onEdit && <button className="link-btn" onClick={onEdit}><Ico h={withIcons("✏️", 18)} /> 編集</button>}
          {memo && isUrl(memo)
            ? <a href={memo.trim()} target="_blank" rel="noopener noreferrer">レシピを開く ›</a>
            : !x.r.custom && <a href={`https://cookpad.com/jp/search/${encodeURIComponent(x.r.n)}`} target="_blank" rel="noopener noreferrer">レシピを探す ›</a>}
        </div>
      </div>
    </div>
  );
}

export default function RecipeTab({ items, recipes, onCook, onAdd, onEdit, onShop }: {
  items: Item[]; recipes: HouseRecipe[];
  onCook: (r: AnyRecipe) => void; onAdd: () => void; onEdit: (r: HouseRecipe) => void;
  onShop: (name: string, recipe: string) => void;
}) {
  const mine = scoreCustom(items, recipes);
  const list = scoreRecipes(items).filter((x) => !x.r.custom);
  const ready = list.filter((x) => !x.miss.length);
  const one = list.filter((x) => x.miss.length);
  const edit = (id?: string) => { const r = recipes.find((y) => y.id === id); return r ? () => onEdit(r) : undefined; };

  return (
    <div className="tab on">
      <div className="h2" style={{ marginTop: 4 }}><Ico h={withIcons("🏠", 18)} /> わが家のレシピ <span className="sub">{recipes.length}品</span>
        <button className="link" onClick={onAdd}>＋ 追加</button></div>
      {mine.length ? (
        <div className="rlist">{mine.map((x) => <Card key={x.r.id} x={x} onCook={onCook} onEdit={edit(x.r.id)} onShop={onShop} />)}</div>
      ) : (
        <button className="calm" style={{ width: "100%" }} onClick={onAdd}>＋ 家の定番料理を登録しておくと、作れるかどうか自動で判定します</button>
      )}

      <div className="h2"><Ico h={withIcons("🍳", 18)} /> 今あるもので作れそう <span className="sub">期限が近い食材を優先</span></div>
      {!list.length ? (
        <div className="empty"><span className="e"><Ico h={withIcons("🍳", 48)} /></span>食材を登録するとおすすめが出ます</div>
      ) : (
        <div className="rlist">
          {ready.length ? ready.map((x) => <Card key={x.r.n} x={x} onCook={onCook} onShop={onShop} />) : <div className="calm">今すぐ作れるものはまだありません</div>}
          {one.length > 0 && <div className="h2">あと1品で作れる</div>}
          {one.slice(0, 6).map((x) => <Card key={x.r.n} x={x} onCook={onCook} onShop={onShop} />)}
        </div>
      )}
    </div>
  );
}
