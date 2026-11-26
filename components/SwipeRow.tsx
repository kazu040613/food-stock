"use client";

import { useRef, useState } from "react";

/**
 * 横スワイプで操作できる行。
 * - 右にスワイプ → onRight(例:1つ使った)
 * - 左にスワイプ → onLeft(例:使い切った)
 * 縦スクロールはそのままブラウザに任せる(touch-action: pan-y)。
 */
export default function SwipeRow({ children, onLeft, onRight, leftLabel, rightLabel, allowRight = true }: {
  children: React.ReactNode;
  onLeft: () => void; onRight: () => void;
  leftLabel: string; rightLabel: string;
  allowRight?: boolean; // false のときは右に少し動くだけで何も起きない
}) {
  const fgRef = useRef<HTMLDivElement>(null);
  const st = useRef({ x: 0, y: 0, dx: 0, id: -1, lock: "" as "" | "x" | "y", moved: false });
  const [dir, setDir] = useState<"" | "left" | "right">("");
  const [armed, setArmed] = useState(false);

  const threshold = () => Math.min(120, (fgRef.current?.offsetWidth ?? 300) * 0.3);
  const setX = (x: number, animate: boolean) => {
    const el = fgRef.current;
    if (!el) return;
    el.style.transition = animate ? "transform .22s ease" : "none";
    el.style.transform = x ? `translateX(${x}px)` : "";
  };

  const down = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    st.current = { x: e.clientX, y: e.clientY, dx: 0, id: e.pointerId, lock: "", moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const s = st.current;
    if (s.id !== e.pointerId) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.lock) {
      if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)) {
        s.lock = "x"; s.moved = true;
        try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch {}
      } else if (Math.abs(dy) > 10) { s.lock = "y"; return; }
      else return;
    }
    if (s.lock !== "x") return;
    if (dx > 0 && !allowRight) {
      // 右には使えない:少しだけ抵抗して動かす(帯は出さない)
      s.dx = 0;
      setX(Math.min(24, dx * 0.15), false);
      setDir(""); setArmed(false);
      return;
    }
    s.dx = dx;
    setX(dx, false);
    setDir(dx < 0 ? "left" : dx > 0 ? "right" : "");
    setArmed(Math.abs(dx) > threshold());
  };
  const end = (e: React.PointerEvent) => {
    const s = st.current;
    if (s.id !== e.pointerId) return;
    s.id = -1;
    if (s.lock !== "x") return;
    const dx = s.dx, t = threshold(), w = fgRef.current?.offsetWidth ?? 300;
    if (dx < -t) {
      setX(-w, true);
      setTimeout(() => { onLeft(); setX(0, false); setDir(""); setArmed(false); }, 200);
      return;
    }
    setX(0, true);
    setTimeout(() => { setDir(""); setArmed(false); }, 220);
    if (dx > t) onRight();
  };
  const cancel = () => { st.current.id = -1; setX(0, true); setDir(""); setArmed(false); };

  return (
    <div className={"swipe" + (dir ? " " + dir : "") + (armed ? " armed" : "")}>
      <div className="swipe-bg right">{rightLabel}</div>
      <div className="swipe-bg left">{leftLabel}</div>
      <div
        ref={fgRef}
        className="swipe-fg"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={cancel}
        onClickCapture={(e) => {
          // スワイプした直後のタップ扱い(詳細が開く)を防ぐ
          if (st.current.moved) { e.stopPropagation(); e.preventDefault(); st.current.moved = false; }
        }}
      >
        {children}
      </div>
    </div>
  );
}
