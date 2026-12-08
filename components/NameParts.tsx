"use client";
import { forwardRef, useEffect, useRef, useState } from "react";

/** 内容量・個数らしい語(パッケージの表記) */
const UNIT = "ml|mL|ML|l|L|cc|g|kg|mg|cm|mm|m|ｇ|ｍｌ|個|枚|本|袋|包|粒|食|切|切れ|ロール|組|足|錠|回分|個入り?|枚入り?|本入り?|袋入り?|ロール入り?|個パック|本パック|パック|P|p|入り?|cm幅|m巻";
const NUM = "(約)?[\\d０-９.．]+";
const SIZE_RE = new RegExp(`^${NUM}\\s*(${UNIT})([×xX*][\\d０-９.．]+\\s*(${UNIT})?)*$`);

/** よく見るメーカー・ブランド名(先頭にあればメーカーとして扱う) */
export const MAKERS = new Set([
  "明治", "森永", "雪印", "メグミルク", "雪印メグミルク", "よつ葉", "タカナシ", "グリコ", "江崎グリコ", "ロッテ", "カルビー", "湖池屋", "亀田", "亀田製菓", "ブルボン",
  "不二家", "東ハト", "ヤマザキ", "山崎", "山崎製パン", "敷島", "Pasco", "パスコ", "フジパン", "日清", "日清食品", "日清製粉", "日清オイリオ", "マルちゃん", "東洋水産",
  "サンヨー食品", "明星", "エースコック", "ハウス", "ハウス食品", "エスビー", "S&B", "ヱスビー", "味の素", "キッコーマン", "ヤマサ", "ミツカン", "キユーピー", "キューピー",
  "カゴメ", "デルモンテ", "ブルドック", "オタフク", "エバラ", "ニッスイ", "マルハニチロ", "ニチレイ", "テーブルマーク", "伊藤ハム", "日本ハム", "丸大", "プリマハム",
  "はごろも", "いなば", "永谷園", "マルコメ", "ハナマルキ", "タマノイ", "マルカン", "J-オイルミルズ", "昭和産業", "伊藤園", "サントリー", "アサヒ", "キリン", "サッポロ",
  "コカ・コーラ", "ダイドー", "ポッカサッポロ", "ヤクルト", "カルピス", "UCC", "AGF", "ネスレ", "セブンプレミアム", "トップバリュ", "無印良品", "コープ",
  "花王", "ライオン", "P&G", "ユニ・チャーム", "ユニチャーム", "エステー", "小林製薬", "アース製薬", "フマキラー", "ジョンソン", "レキットベンキーザー", "大王製紙",
  "日本製紙", "王子ネピア", "ネピア", "エリエール", "スコッティ", "クレハ", "旭化成", "東洋アルミ", "三菱アルミ", "サンコー", "アイリスオーヤマ", "パナソニック", "富士通",
  "資生堂", "コーセー", "ロート", "ロート製薬", "大正製薬", "第一三共", "久光製薬", "アリナミン", "興和",
]);

export type Parts = { maker: string; product: string; size: string };

export const joinName = (p: Parts) =>
  [p.maker, p.product, p.size].map((s) => s.trim().replace(/\s+/g, " ")).filter(Boolean).join(" ");

/** 「明治 おいしい牛乳 1000ml」→ メーカー・商品名・容量 に分ける(だいたいで十分。分け方がずれても、つなげた名前は同じ) */
/** 商品データベースが教えてくれたメーカー名を覚える(名前を分けるときに使う) */
export function learnMaker(maker?: string | null) {
  const m = (maker ?? "").trim().normalize("NFKC");
  if (m && m.length <= 20 && !/\s/.test(m)) MAKERS.add(m);
}

export function splitName(name: string): Parts {
  const t = name.trim().split(/\s+/).filter(Boolean);
  if (!t.length) return { maker: "", product: "", size: "" };
  // 後ろから、内容量らしい語をまとめて取る(例:「25cm×15m」「3個 パック」)
  const sz: string[] = [];
  while (t.length > 1 && SIZE_RE.test(t[t.length - 1].normalize("NFKC"))) sz.unshift(t.pop()!);
  // メーカー:知っているメーカー名か、語が3つ以上あるときの先頭だけ(「アルミホイル 25cm」の「アルミホイル」をメーカーにしない)
  const first = t[0]?.normalize("NFKC") ?? "";
  const maker = t.length >= 2 && (MAKERS.has(first) || t.length >= 3) ? t.shift()! : "";
  return { maker, product: t.join(" "), size: sz.join(" ") };
}

/** 単位ボタン。数字ごとに、ありえる範囲の単位だけ出す(例:「1000」に kg・L・個パックは出さない) */
const UNITS: { u: string; min: number; max: number; dec?: boolean }[] = [
  { u: "ml", min: 5, max: 5000 },
  { u: "L", min: 0.1, max: 20, dec: true },
  { u: "g", min: 1, max: 5000 },
  { u: "kg", min: 0.1, max: 30, dec: true },
  { u: "個", min: 1, max: 100 },
  { u: "枚", min: 1, max: 1000 },
  { u: "本", min: 1, max: 48 },
  { u: "個パック", min: 2, max: 24 },
];

/** 入れた数字に合う単位(数字がまだなら全部) */
export function unitsFor(num: string): string[] {
  const n = Number(num.normalize("NFKC"));
  if (!num || !Number.isFinite(n)) return UNITS.map((x) => x.u);
  const dec = !Number.isInteger(n);
  return UNITS.filter((x) => n >= x.min && n <= x.max && (!dec || x.dec)).map((x) => x.u);
}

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
          {unitsFor(num).map((u) => (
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
