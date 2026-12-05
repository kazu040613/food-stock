"use client";
import DateField from "./DateField";
import { addDays, md } from "@/lib/logic";

const CHIPS: [number, string][] = [[0, "今日"], [-1, "昨日"], [-2, "2日前"], [-3, "3日前"]];

/** 冷凍した日と、冷凍の目安日数を選ぶ欄 */
export default function FreezeDate({ at, days, onAt, onDays }: {
  at: string; days: number; onAt: (v: string) => void; onDays: (n: number) => void;
}) {
  const d = Math.max(1, Number(days) || 30);
  return (
    <div className="fz-date">
      <div className="fz-h">冷凍した日</div>
      <div className="dates">
        {CHIPS.map(([n, l]) => {
          const v = addDays(n);
          return (
            <button key={n} type="button" className={"dchip" + (v === at ? " on" : "")} onClick={() => onAt(v)}>
              {l}<small>{md(v)}</small>
            </button>
          );
        })}
      </div>
      <DateField label="冷凍した日" past value={at} onChange={onAt} />
      <div className="fz-days">
        <span>冷凍の目安</span>
        <div className="stepper">
          <button type="button" onClick={() => onDays(Math.max(1, d - 1))}>−</button>
          <input type="number" min={1} value={d} onChange={(e) => onDays(Number(e.target.value))} />
          <span className="unit">日</span>
          <button type="button" onClick={() => onDays(d + 1)}>＋</button>
        </div>
      </div>
      <div className="fz-until">→ <b>{md(addDays(d, at || addDays(0)))}</b>ごろまでに食べる目安</div>
    </div>
  );
}
