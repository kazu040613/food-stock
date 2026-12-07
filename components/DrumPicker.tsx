"use client";
// 日付のドラムロール(年・月・日を上下にはじいて選ぶ)。音や振動はなし
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const ITEM = 44; // 1行の高さ(px)
const VISIBLE = 5; // 見えている行数(真ん中が選ばれる)
const WD = "日月火水木金土";

const pad = (n: number) => String(n).padStart(2, "0");
const daysIn = (y: number, m: number) => new Date(y, m, 0).getDate(); // m は 1〜12
const toStr = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** 1本のドラム。scroll-snap で1つずつ止まる */
function Wheel({ items, index, onPick, suffix, label }: {
  items: number[]; index: number; onPick: (i: number) => void; suffix: string; label: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settling = useRef(false);

  // 外から位置が変わったとき(最初に開いたとき・日数が減って寄せたとき)はそこへ回す
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const want = index * ITEM;
    if (Math.abs(el.scrollTop - want) > 2) {
      settling.current = true;
      el.scrollTop = want;
      requestAnimationFrame(() => { settling.current = false; });
    }
  }, [index, items.length]);

  const onScroll = () => {
    if (settling.current) return;
    if (timer.current) clearTimeout(timer.current);
    // 指を離して止まったら、真ん中の行を選ぶ
    timer.current = setTimeout(() => {
      const el = ref.current;
      if (!el) return;
      const i = Math.max(0, Math.min(items.length - 1, Math.round(el.scrollTop / ITEM)));
      if (i !== index) onPick(i);
    }, 90);
  };

  return (
    <div className="drum-col" ref={ref} onScroll={onScroll} role="listbox" aria-label={label} tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "ArrowDown") { e.preventDefault(); onPick(Math.min(items.length - 1, index + 1)); }
        if (e.key === "ArrowUp") { e.preventDefault(); onPick(Math.max(0, index - 1)); }
      }}>
      <div style={{ height: ITEM * Math.floor(VISIBLE / 2) }} aria-hidden />
      {items.map((v, i) => (
        <div key={v} role="option" aria-selected={i === index} className={"drum-item" + (i === index ? " on" : "")}
          onClick={() => { ref.current?.scrollTo({ top: i * ITEM, behavior: "smooth" }); onPick(i); }}>
          {v}<small>{suffix}</small>
        </div>
      ))}
      <div style={{ height: ITEM * Math.floor(VISIBLE / 2) }} aria-hidden />
    </div>
  );
}

export default function DrumPicker({ label, value, past, onDone, onClose }: {
  label: string;
  /** "YYYY-MM-DD"。空なら今日 */
  value: string;
  /** 購入日・冷凍した日など、過去の日付を選ぶ欄 */
  past?: boolean;
  onDone: (v: string) => void;
  onClose: () => void;
}) {
  const now = new Date();
  const init = value ? new Date(value + "T00:00:00") : now;
  const ty = now.getFullYear();
  // 期限は今年〜10年先(缶詰・水・防災食など)、購入日・冷凍日は去年〜今年。今入っている日付の年は必ず含める
  let from = past ? ty - 1 : ty, to = past ? ty : ty + 10;
  from = Math.min(from, init.getFullYear()); to = Math.max(to, init.getFullYear());
  const years = Array.from({ length: to - from + 1 }, (_, i) => from + i);
  const months = Array.from({ length: 12 }, (_, i) => i + 1);

  const [y, setY] = useState(init.getFullYear());
  const [m, setM] = useState(init.getMonth() + 1);
  const [d, setD] = useState(init.getDate());
  const [show, setShow] = useState(false);
  const dim = daysIn(y, m);
  const days = Array.from({ length: dim }, (_, i) => i + 1);
  // 月や年を変えて、その月にない日(31日→2月など)になったら月末に寄せる
  useEffect(() => { if (d > dim) setD(dim); }, [d, dim]);

  useEffect(() => {
    requestAnimationFrame(() => setShow(true));
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const dd = Math.min(d, dim);
  const sel = new Date(y, m - 1, dd);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const n = Math.round((sel.getTime() - today.getTime()) / 86400000);
  const rel = n === 0 ? "今日" : n === 1 ? "明日" : n === -1 ? "昨日" : n > 0 ? `あと${n}日` : `${-n}日前`;
  const tone = past ? "" : n < 0 ? " over" : n <= 1 ? " soon" : "";

  const done = useCallback(() => onDone(toStr(y, m, Math.min(d, daysIn(y, m)))), [y, m, d, onDone]);

  return createPortal(
    <div className={"drum-wrap" + (show ? " show" : "")} onClick={onClose}>
      <div className="drum-sheet" role="dialog" aria-label={label} onClick={(e) => e.stopPropagation()}>
        <div className="drum-head">
          <small>{label}</small>
          <b>{y}年{m}月{dd}日<span>({WD[sel.getDay()]})</span></b>
          <em className={"drum-rel" + tone}>{rel}</em>
        </div>
        <div className="drum-body" style={{ height: ITEM * VISIBLE }}>
          <div className="drum-band" style={{ top: ITEM * Math.floor(VISIBLE / 2), height: ITEM }} aria-hidden />
          <Wheel label="年" items={years} index={Math.max(0, years.indexOf(y))} suffix="年" onPick={(i) => setY(years[i])} />
          <Wheel label="月" items={months} index={m - 1} suffix="月" onPick={(i) => setM(months[i])} />
          <Wheel label="日" items={days} index={dd - 1} suffix="日" onPick={(i) => setD(days[i])} />
        </div>
        <div className="drum-acts">
          <button className="drum-cancel" onClick={onClose}>やめる</button>
          <button className="drum-ok" onClick={done}>決定</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
