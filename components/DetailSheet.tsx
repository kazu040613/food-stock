"use client";

import { catOf, emojiOf, longLabel, lookupFood, md, S, SI, status } from "@/lib/logic";
import type { Category, Item } from "@/lib/types";

export default function DetailSheet({ item, cats, onClose, onQty, onOpen, onDone, onEdit, onDelete }: {
  item: Item | null; cats: Category[]; onClose: () => void;
  onQty: (i: Item, n: number) => void; onOpen: (i: Item) => void; onDone: (i: Item) => void;
  onEdit: (i: Item) => void; onDelete: (i: Item) => void;
}) {
  const show = Boolean(item);
  const i = item;
  let body: React.ReactNode = null;

  if (i) {
    const f = lookupFood(i.name);
    const st = status(i);
    const c = catOf(cats, i.cat);
    const canOpen = !i.opened && f && (f.od || f.ost);
    const moveTo = f?.ost && f.ost !== i.store ? f.ost : null;
    const sub = i.type === "bought" ? `購入日 ${md(i.date)}` : `${i.type === "shohi" ? "消費" : "賞味"}期限 ${md(i.date)}`;
    const note = st === "expired"
      ? i.type === "shomi" ? "賞味期限なので、見た目やにおいで判断を" : i.type === "shohi" ? "消費期限切れ。食べないようにしましょう" : "状態を確認してください"
      : "";
    body = (
      <>
        <div className="sheet-head">
          <div className="big-emoji">{emojiOf(i, cats)}</div>
          <div>
            <div className="nm">{i.name}</div>
            <div className="meta">{c.icon} {c.name}{i.opened ? " · 開封済み" : ""}{i.memo ? " · " + i.memo : ""}</div>
          </div>
        </div>
        <div className={"dl " + st}>
          <b>{longLabel(i)}</b>
          <div className="r">{sub}{note && <><br />{note}</>}</div>
        </div>
        <div className="tip">
          <b>{SI[i.store]} {S[i.store]}で保存</b>
          {!i.opened && moveTo && <span className="warn">⚠ 開封したら {SI[moveTo]} {S[moveTo]} へ(目安{f!.od}日)</span>}
          {i.opened && i.opened_at && f?.od && <span className="ln">開封日 {md(i.opened_at)}・開封後は{f.od}日が目安</span>}
          {f?.tip && <span className="ln">💡 {f.tip}</span>}
        </div>
        <div className="block row">
          <b style={{ fontSize: 14 }}>残り</b>
          <div className="stepper" style={{ marginLeft: "auto" }}>
            <button onClick={() => onQty(i, i.qty - 1)}>−</button>
            <input type="number" value={i.qty} readOnly />
            <span className="unit">{i.unit}</span>
            <button onClick={() => onQty(i, i.qty + 1)}>＋</button>
          </div>
        </div>
        <div className="actions">
          {canOpen && <button className="act warn full" onClick={() => onOpen(i)}>📭 開封した{moveTo ? `(${S[moveTo]}へ移す)` : ""}</button>}
          <button className="act primary" onClick={() => onDone(i)}>✓ 使い切った</button>
          <button className="act" onClick={() => onEdit(i)}>✏️ 編集</button>
        </div>
        <button className="del" onClick={() => onDelete(i)}>削除する</button>
      </>
    );
  }

  return (
    <>
      <div className={"scrim" + (show ? " show" : "")} onClick={onClose} />
      <div className={"sheet" + (show ? " show" : "")} role="dialog" aria-modal="true">
        <div className="grab" />
        {body}
      </div>
    </>
  );
}
