"use client";
import { diffDays } from "@/lib/logic";

const WD = "日月火水木金土";

function relLabel(n: number) {
  if (n === 0) return "今日";
  if (n === 1) return "明日";
  if (n === -1) return "昨日";
  return n > 0 ? `${n}日後` : `${-n}日前`;
}

/** 日付の選択欄。見た目は大きな日付表示で、タップするとスマホ標準のカレンダーが開く */
export default function DateField({ label, value, onChange, past = false }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  /** 購入日など、過去の日付を選ぶ欄 */
  past?: boolean;
}) {
  const d = value ? new Date(value + "T00:00:00") : null;
  const n = value ? diffDays(value) : 0;
  const thisYear = d && d.getFullYear() === new Date().getFullYear();
  const tone = !value ? "" : past ? "" : n < 0 ? " over" : n <= 1 ? " soon" : "";
  return (
    <label className={"date-field" + tone}>
      <span className="df-ico" aria-hidden>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <rect x="3" y="5" width="18" height="16" rx="3" /><path d="M3 10h18M8 3v4M16 3v4" />
        </svg>
      </span>
      <span className="df-main">
        <small>{label}</small>
        {d ? (
          <b>
            {!thisYear && <span className="df-y">{d.getFullYear()}年</span>}
            {d.getMonth() + 1}月{d.getDate()}日<span className="df-wd">({WD[d.getDay()]})</span>
          </b>
        ) : <b className="df-empty">日付を選ぶ</b>}
      </span>
      {d && <span className="df-rel">{relLabel(n)}</span>}
      <span className="df-chev" aria-hidden>›</span>
      <input type="date" value={value} aria-label={label}
        onClick={(e) => { try { (e.currentTarget as HTMLInputElement).showPicker?.(); } catch {} }}
        onChange={(e) => e.target.value && onChange(e.target.value)} />
    </label>
  );
}
