"use client";

/** 箱・パック買い(入数)と「残り◯で買い物リストへ」の入力。食品・日用品の登録画面で共通 */

export type Pack = { on: boolean; packs: number; size: number; packUnit: string };
export const PACK_UNITS = ["箱", "パック", "袋", "ケース", "セット", "缶パック"];
export const noPack = (): Pack => ({ on: false, packs: 1, size: 10, packUnit: "箱" });
export const packFrom = (x?: { pack_size?: number | null; pack_unit?: string | null; qty?: number }): Pack =>
  x?.pack_size && x.pack_size >= 2
    ? { on: true, packs: Math.max(1, Math.round(((x.qty ?? x.pack_size) / x.pack_size) * 100) / 100), size: x.pack_size, packUnit: x.pack_unit || "箱" }
    : noPack();
/** 保存する中身の数と、入数の項目 */
export const packFields = (p: Pack, qty: number) =>
  p.on && p.size >= 2
    ? { qty: Math.max(1, Math.round(p.packs * p.size * 100) / 100), pack_size: Math.round(p.size), pack_unit: p.packUnit }
    : { qty, pack_size: null, pack_unit: null };
/** 「残り◯」の入力(空ならしない) */
export const lowQtyOf = (s: string) => (s.trim() === "" || isNaN(Number(s)) ? null : Math.max(0, Number(s)));

export default function PackFields({ pack, setPack, unit, units, setUnit, lowQty, setLowQty }: {
  pack: Pack; setPack: (p: Pack) => void;
  unit: string; units: string[]; setUnit: (u: string) => void;
  lowQty: string; setLowQty: (s: string) => void;
}) {
  const set = (x: Partial<Pack>) => setPack({ ...pack, ...x });
  const total = Math.round(pack.packs * pack.size * 100) / 100;
  const u = unit || "個";
  return (
    <div className="pack">
      <label className="pack-toggle">
        <input type="checkbox" checked={pack.on}
          onChange={(e) => {
            set({ on: e.target.checked });
            // 「1箱」で登録しかけていたら、中身の単位は「個」にする
            if (e.target.checked && PACK_UNITS.includes(unit)) setUnit("個");
          }} />
        <span>箱・パックでまとめて買った</span>
      </label>
      {pack.on && (
        <div className="pack-body">
          <div className="pack-row">
            <div className="stepper sm">
              <button onClick={() => set({ packs: Math.max(1, pack.packs - 1) })}>−</button>
              <input type="number" min={1} value={pack.packs} onChange={(e) => set({ packs: Math.max(0, Number(e.target.value)) })} />
              <button onClick={() => set({ packs: pack.packs + 1 })}>＋</button>
            </div>
            <select className="pack-sel" value={pack.packUnit} onChange={(e) => set({ packUnit: e.target.value })}>
              {PACK_UNITS.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <span className="pack-x">×</span>
            <input className="pack-size" type="number" min={2} value={pack.size} onChange={(e) => set({ size: Math.max(0, Number(e.target.value)) })} />
            <select className="pack-sel" value={units.includes(u) ? u : ""} onChange={(e) => setUnit(e.target.value)}>
              {!units.includes(u) && <option value="">{u}</option>}
              {units.filter((x) => !PACK_UNITS.includes(x)).map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <span className="pack-x">入り</span>
          </div>
          <div className="pack-total">合計 <b>{total}{u}</b> として登録します(1つ使うと1{u}ずつ減ります)</div>
        </div>
      )}
      <label className="pack-low">
        <span>残り</span>
        <input type="number" min={0} inputMode="numeric" value={lowQty} placeholder="—" onChange={(e) => setLowQty(e.target.value)} />
        <span>{u}になったら、買い物リストへ自動で入れる</span>
      </label>
    </div>
  );
}
