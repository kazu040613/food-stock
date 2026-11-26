"use client";

import { useEffect, useRef } from "react";

/**
 * 下から出てくるシート。
 * - 下にスワイプ(引っぱる)と閉じる
 * - 背景のタップ、右上の✕、Escキーでも閉じる
 */
export default function Sheet({ open, onClose, children }: {
  open: boolean; onClose: () => void; children: React.ReactNode;
}) {
  const sheetRef = useRef<HTMLDivElement>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  // Escキー
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  // 下スワイプで閉じる
  useEffect(() => {
    const el = sheetRef.current;
    if (!el) return;
    let startY = 0, startT = 0, dy = 0, dragging = false, tracking = false;

    const reset = () => {
      el.style.transition = "";
      el.style.transform = "";
      if (scrimRef.current) scrimRef.current.style.opacity = "";
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      startY = e.touches[0].clientY; startT = Date.now(); dy = 0;
      tracking = true; dragging = false;
    };
    const onMove = (e: TouchEvent) => {
      if (!tracking) return;
      dy = e.touches[0].clientY - startY;
      // 中身がいちばん上までスクロールされているときだけ、引っぱって閉じる動きにする
      if (!dragging) {
        if (dy > 8 && el.scrollTop <= 0) dragging = true;
        else if (dy < -4 || el.scrollTop > 0) { tracking = false; return; }
        else return;
      }
      e.preventDefault();
      const y = Math.max(0, dy);
      el.style.transition = "none";
      el.style.transform = `translate(-50%, ${y}px)`;
      if (scrimRef.current) scrimRef.current.style.opacity = String(Math.max(0, 1 - y / 400));
    };
    const onEnd = () => {
      if (!tracking) return;
      tracking = false;
      if (!dragging) return;
      dragging = false;
      const speed = dy / Math.max(1, Date.now() - startT); // px/ms
      const shouldClose = dy > 110 || (dy > 60 && speed > 0.5);
      reset();
      if (shouldClose) closeRef.current();
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);

  return (
    <>
      <div ref={scrimRef} className={"scrim" + (open ? " show" : "")} onClick={onClose} />
      <div ref={sheetRef} className={"sheet" + (open ? " show" : "")} role="dialog" aria-modal="true">
        <div className="grab" />
        <button className="sheet-x" onClick={onClose} aria-label="閉じる">✕</button>
        {children}
      </div>
    </>
  );
}
