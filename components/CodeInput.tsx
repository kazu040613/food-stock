"use client";
import { useEffect, useRef } from "react";
import { normCode, validCode } from "@/lib/dict";

/** バーコードの番号を手で入れる欄。番号がそろって正しければ、自動で商品を探す(反映ボタンなし) */
export default function CodeInput({ value, onChange, onLookup, status }: {
  value: string;
  onChange: (v: string) => void;
  onLookup: (code: string) => void;
  /** 探している・見つかった などの表示(親から) */
  status?: string;
}) {
  const last = useRef(""); // 同じ番号は1回だけ探す
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    const v = value;
    if (!validCode(v)) return;
    const code = normCode(v);
    if (code === last.current) return;
    // 13桁はすぐ。8桁・12桁は、まだ打っている途中かもしれないので少し待つ
    timer.current = setTimeout(() => {
      last.current = code;
      (document.activeElement as HTMLElement | null)?.blur();
      onLookup(code);
    }, v.length === 13 ? 0 : 900);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = value.length;
  const msg = status
    ?? (n === 0 ? "8桁か13桁の数字を入れると、自動で探します"
      : n === 13 && !validCode(value) ? "⚠️ 番号が正しくないようです(打ち間違いがないか確認してね)"
      : n > 13 ? "⚠️ 数字が多すぎます"
      : validCode(value) ? "" : `${n}桁(8桁か13桁で自動で探します)`);

  return (
    <div className="code-row show">
      <input inputMode="numeric" enterKeyHint="search" placeholder="JANコード(13桁)" value={value} autoComplete="off"
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 14))}
        onKeyDown={(e) => { if (e.key === "Enter" && validCode(value)) { last.current = normCode(value); onLookup(normCode(value)); } }} />
      {msg && <div className="code-status">{msg}</div>}
    </div>
  );
}
