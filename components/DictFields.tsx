"use client";
import { useEffect, useMemo, useState } from "react";
import { S } from "@/lib/logic";
import { oftenSmallPacks, parsePack } from "@/lib/packParse";
import type { Category, Kind, Store } from "@/lib/types";
import { PACK_UNITS } from "./PackFields";

/** 辞書づくりの入力部品:押しやすい大きさのボタン(食品/日用品・カテゴリ・保存・数え方) */

export function KindPick({ kind, onChange }: { kind: Kind; onChange: (k: Kind) => void }) {
  return (
    <div className="dk-kind">
      <button type="button" className={kind === "food" ? "on" : ""} onClick={() => onChange("food")}>🥫 食品</button>
      <button type="button" className={kind === "daily" ? "on" : ""} onClick={() => onChange("daily")}>🧻 日用品</button>
    </div>
  );
}

export function CatGrid({ cats, value, onChange }: { cats: Category[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="dk-field"><span className="dk-lbl">カテゴリ</span>
      <div className="dk-grid">
        {cats.map((c) => (
          <button type="button" key={c.id} className={value === c.id ? "on" : ""} onClick={() => onChange(c.id)}>
            <i>{c.icon}</i>{c.name}
          </button>
        ))}
      </div>
    </div>
  );
}

const STORES: Store[] = ["room", "fridge", "freezer", "vege"];
export function StorePick({ value, onChange }: { value: Store; onChange: (s: Store) => void }) {
  return (
    <div className="dk-field"><span className="dk-lbl">保存</span>
      <div className="dk-grid four">
        {STORES.map((s) => <button type="button" key={s} className={value === s ? "on" : ""} onClick={() => onChange(s)}>{S[s]}</button>)}
      </div>
    </div>
  );
}

/** 単位:よく使うものはボタン、ほかは「その他」から */
function UnitPick({ kind, units, value, onChange }: { kind: Kind; units: string[]; value: string; onChange: (u: string) => void }) {
  const common = kind === "daily" ? ["個", "本", "袋", "箱", "ロール"] : ["個", "本", "袋", "パック", "箱"];
  const other = !common.includes(value);
  return (
    <div className="dk-grid six">
      {common.map((u) => <button type="button" key={u} className={value === u ? "on" : ""} onClick={() => onChange(u)}>{u}</button>)}
      <label className={"dk-other" + (other ? " on" : "")}>
        <span>{other ? value : "その他"}▾</span>
        <select value={units.includes(value) ? value : ""} onChange={(e) => onChange(e.target.value)}>
          {!units.includes(value) && <option value="">{value}</option>}
          {units.map((u) => <option key={u} value={u}>{u}</option>)}
        </select>
      </label>
    </div>
  );
}

/** 中身の数え方(箱・パックの中に入っているもの) */
const INNER_UNITS = ["個", "袋", "本", "枚", "食", "包", "缶", "ロール"];
const SIZES = [2, 3, 4, 5, 6, 8, 10, 12, 24];

export type PackValue = { pack: string; packUnit: string; unit: string };

/**
 * 数え方:「中は小分けになっていますか?」+ 単位。
 * 名前に「×6個」「6個入」などがあれば自動で入れる。迷うときは聞く。最後に在庫での見え方を出す
 */
export function PackBox({ name, kind, units, unit, pack, packUnit, onChange }: {
  name: string; kind: Kind; units: string[]; unit: string; pack: string; packUnit: string;
  onChange: (v: Partial<PackValue>) => void;
}) {
  const guess = useMemo(() => parsePack(name), [name]);
  // 自分で選んだら自動では変えない。保存済みの入数があるときも同じ
  const [touched, setTouched] = useState(Boolean(pack));
  const [on, setOn] = useState(Boolean(pack));
  const [auto, setAuto] = useState<{ size: string; text: string } | null>(null);

  useEffect(() => {
    // 外から入数が入った(辞書から読み込んだ など)
    if (pack && pack !== auto?.size) { if (!touched) setTouched(true); if (!on) setOn(true); return; }
    if (touched) return;
    if (guess?.sure) {
      const size = String(guess.size);
      if (pack !== size || unit !== guess.unit || auto?.text !== guess.text) {
        setAuto({ size, text: guess.text });
        onChange({ pack: size, packUnit: guess.packUnit, unit: guess.unit });
      }
      if (!on) setOn(true);
    } else if (auto) {
      // 名前を直して読み取れなくなった:自動で入れた分を戻す
      setAuto(null); setOn(false);
      if (pack === auto.size) onChange({ pack: "" });
    }
  }, [name, pack]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = (v: boolean) => {
    setTouched(true); setAuto(null); setOn(v);
    if (!v) onChange({ pack: "" });
    // 「1箱」で数えていたら、中身は「個」にする
    else if (PACK_UNITS.includes(unit)) onChange({ unit: "個" });
  };
  const accept = () => {
    if (!guess) return;
    setTouched(true); setOn(true); setAuto(null);
    onChange({ pack: String(guess.size), packUnit: guess.packUnit, unit: guess.unit });
  };
  const n = Math.round(Number(pack));
  const ok = n >= 2 && n <= 1000;
  const u = unit || "個";
  const inner = INNER_UNITS.includes(u) ? INNER_UNITS : [u, ...INNER_UNITS];
  const ask = !touched && !on && guess && !guess.sure;
  const hint = !on && !guess && oftenSmallPacks(name);

  return (
    <div className="dk-field"><span className="dk-lbl">数え方</span>
      <div className="dpk">
        {ask && (
          <div className="dpk-ask">
            <p>「{guess.text}」は、<b>{guess.size}{guess.unit}入り</b>として数えますか?</p>
            <div className="dpk-acts">
              <button type="button" className="primary" onClick={accept}>はい</button>
              <button type="button" onClick={() => choose(false)}>1つずつ数える</button>
            </div>
          </div>
        )}
        <p className={"dpk-q" + (hint ? " hint" : "")}>
          中は小分けになっていますか?
          {hint && <small>「〜の素」「ルー」などは、箱の中が何袋かに分かれていることがあります</small>}
        </p>
        <div className="dk-kind sm">
          <button type="button" className={!on ? "on" : ""} onClick={() => choose(false)}>なし</button>
          <button type="button" className={on ? "on" : ""} onClick={() => choose(true)}>あり(箱・パック)</button>
        </div>
        {auto && on && (
          <div className="dpk-auto">「{auto.text}」から読み取りました
            <button type="button" onClick={() => choose(false)}>ちがう</button>
          </div>
        )}
        {on ? (
          <>
            <div className="dpk-line">
              <span>1</span>
              <select value={packUnit} onChange={(e) => { setTouched(true); setAuto(null); onChange({ packUnit: e.target.value }); }}>
                {PACK_UNITS.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
              <span>に</span>
              <input type="number" min={2} inputMode="numeric" value={pack} placeholder="—"
                onChange={(e) => { setTouched(true); setAuto(null); onChange({ pack: e.target.value }); }} />
              <select value={u} onChange={(e) => { setTouched(true); onChange({ unit: e.target.value }); }}>
                {inner.map((x) => <option key={x} value={x}>{x}</option>)}
              </select>
              <span>入り</span>
            </div>
            <div className="dpk-sizes">
              {SIZES.map((s) => (
                <button type="button" key={s} className={n === s ? "on" : ""}
                  onClick={() => { setTouched(true); setAuto(null); onChange({ pack: String(s) }); }}>{s}</button>
              ))}
            </div>
          </>
        ) : (
          <>
            <span className="dk-sub">1つを何と数えますか?</span>
            <UnitPick kind={kind} units={units} value={u} onChange={(x) => onChange({ unit: x })} />
          </>
        )}
        <div className="dpk-preview">
          {on && ok ? <>在庫では → <b>{n}{u}({n}{u}入り×1{packUnit})</b><small>1{u}使うと「{n - 1}{u}」になります</small></>
            : on ? <>中に入っている数を選んでください</>
            : <>在庫では → <b>1{u}</b> と数えます</>}
        </div>
      </div>
    </div>
  );
}
