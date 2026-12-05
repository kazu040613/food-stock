"use client";
import { forwardRef, useEffect, useRef, useState } from "react";

/** 内容量・個数らしい語(パッケージの表記) */
const SIZE_RE = /^(約)?[\d０-９.．]+\s*(ml|mL|ML|l|L|cc|g|kg|ｇ|ｍｌ|個|枚|本|袋|包|粒|食|切|切れ|ロール|m|組|足|錠|回分|個入り?|枚入り?|本入り?|袋入り?|個パック|本パック|パック|P|p|入り?)(×[\d０-９]+.*)?$/;

export type Parts = { maker: string; product: string; size: string };

export const joinName = (p: Parts) =>
  [p.maker, p.product, p.size].map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean).join(" ");

/** 「明治 おいしい牛乳 1000ml」→ メーカー・商品名・容量 に分ける(だいたいで十分) */
export function splitName(name: string): Parts {
  const t = name.trim().split(/\s+/).filter(Boolean);
  if (!t.length) return { maker: "", product: "", size: "" };
  let size = "";
  if (t.length > 1 && SIZE_RE.test(t[t.length - 1])) size = t.pop()!;
  const maker = t.length >= 2 ? t.shift()! : "";
  return { maker, product: t.join(" "), size };
}

const UNITS = ["ml", "L", "g", "kg", "個", "枚", "本", "個パック"];

/** 商品名を「メーカー/商品名/内容量・個数」に分けて入れる欄。結果は1つの名前にまとめて返す */
const NameParts = forwardRef<HTMLInputElement, { value: string; onChange: (name: string) => void; compact?: boolean; noPreview?: boolean;
    /** 肉・魚・野菜など:商品名だけを出し、メーカー・内容量は「＋」で開く */
    simple?: boolean }>(
  function NameParts({ value, onChange, compact, noPreview, simple }, ref) {
    const [p, setP] = useState<Parts>(() => splitName(value));
    const last = useRef(value);
    // 外から名前が入ったとき(辞書・商品DBから自動で入った など)は分け直す
    useEffect(() => {
      if (value !== last.current) { last.current = value; setP(splitName(value)); }
    }, [value]);
    const set = (x: Partial<Parts>) => {
      const n = { ...p, ...x }; setP(n);
      const name = joinName(n); last.current = name; onChange(name);
    };
    const [more, setMore] = useState(false);
    const showAll = !simple || more || Boolean(p.maker || p.size);
    const num = (p.size.match(/[\d０-９.．]+/) ?? [""])[0];
    const preview = joinName(p);
    return (
      <div className={"name-parts" + (compact ? " compact" : "")}>
        {showAll && <label className="np-f"><span>メーカー</span>
          <input ref={ref} value={p.maker} placeholder="例:明治" autoComplete="off" onChange={(e) => set({ maker: e.target.value })} />
        </label>}
        <label className="np-f"><span>商品名<em>必須</em></span>
          <input ref={showAll ? undefined : ref} value={p.product} placeholder="例:おいしい牛乳" autoComplete="off" onChange={(e) => set({ product: e.target.value })} />
        </label>
        {!showAll && <button type="button" className="np-more" onClick={() => setMore(true)}>＋ メーカー・内容量も入れる</button>}
        {showAll && <><label className="np-f"><span>内容量・個数</span>
          <input value={p.size} placeholder="例:1000ml / 60g(数字だけでも可)" autoComplete="off" onChange={(e) => set({ size: e.target.value })} />
        </label>
        {/^[\d０-９.．]+$/.test(p.size.trim()) && <div className="np-units">
          {UNITS.map((u) => (
            <button key={u} type="button" disabled={!num} className={num && p.size === num + u ? "on" : ""}
              onClick={() => set({ size: num + u })}>{num || "◯"}{u}</button>
          ))}
        </div>}</>}
        {!noPreview && <div className="np-preview">
          <small>登録される名前</small>
          <b>{preview || "—"}</b>
        </div>}
      </div>
    );
  });
export default NameParts;
