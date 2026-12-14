"use client";
import PackControls from "./PackControls";
import { withIcons } from "@/lib/icons";
import Tx from "./Tx";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";

import { useEffect, useState } from "react";
import Sheet from "./Sheet";
import FreezeDate from "./FreezeDate";
import PlacePicker from "./PlacePicker";
import {
  addDays, canFreeze, catIcon, catOf, emojiOf, storeIcon, fmtQty, freezeDays, spareCount, freezeTip, isFrozen, longLabel, foodOf, CAT_TIP, md, S, SI, status,
} from "@/lib/logic";
import type { Category, Item } from "@/lib/types";

export default function DetailSheet({ item, cats, places, onClose, onQty, onLowQty, onOpen, onDone, onEdit, onDelete, onFreeze, onThaw, onHalf, onLow, onPlace, onAddPlace }: {
  item: Item | null; cats: Category[]; onClose: () => void;
  onQty: (i: Item, n: number) => void; onLowQty: (i: Item, n: number | null) => void; onOpen: (i: Item) => void; onDone: (i: Item) => void;
  onEdit: (i: Item) => void; onDelete: (i: Item) => void;
  onFreeze: (i: Item, n: number, at: string, days: number) => void; onThaw: (i: Item) => void; onHalf: (i: Item) => void; onLow: (i: Item) => void;
  /** 常温の置き場所 */
  places: string[]; onPlace: (i: Item, place: string) => void; onAddPlace: (name: string) => void;
}) {
  const show = Boolean(item);
  const i = item;
  const [freezing, setFreezing] = useState(false); // 「何個・いつ冷凍した?」を表示中
  const [fzAt, setFzAt] = useState(addDays(0));
  const [fzD, setFzD] = useState(0);
  const [fzN, setFzN] = useState(1);
  useEffect(() => { setFreezing(false); setFzN(item?.qty ?? 1); }, [item?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  let body: React.ReactNode = null;

  if (i) {
    const f = foodOf(i.name, i.cat);
    const st = status(i);
    const c = catOf(cats, i.cat);
    const frozen = isFrozen(i);
    const canOpen = !frozen && !i.thawed_at && !i.opened && f && (f.od || f.ost);
    const moveTo = f?.ost && f.ost !== i.store ? f.ost : null;
    const fzDays = freezeDays(i.name);
    const freezable = canFreeze(i);
    const sub = i.thawed_at ? `解凍日 ${md(i.thawed_at)}`
      : frozen ? `冷凍日 ${md(i.frozen_at!)}・目安${i.frozen_days || fzDays || 30}日`
      : i.type === "bought" ? `購入日 ${md(i.date)}` : i.type === "none" ? "期限表示なし(アイスなど)" : `${i.type === "shohi" ? "消費" : "賞味"}期限 ${md(i.date)}`;
    const note = st !== "expired" ? ""
      : frozen ? "冷凍焼けしていないか確認を"
      : i.thawed_at ? "解凍したものは早めに。状態を確認してください"
      : i.type === "shomi" ? "賞味期限なので、見た目やにおいで判断を"
      : i.type === "shohi" ? "消費期限切れ。食べないようにしましょう" : "状態を確認してください";
    const n = Math.min(i.qty, Math.max(1, fzN));
    // 肉・魚・野菜は冷凍することが多いので、「冷凍した」を上のほうに出す
    const freezeFirst = ["meat", "veg"].includes(i.cat);
    const freezeUi = (
      <>
          {freezable && !freezing && (
            <button className="act freeze full" onClick={() => { setFzAt(addDays(0)); setFzD(fzDays || 30); setFreezing(true); }}>
              <Ico h={withIcons("🧊", 18)} /> 冷凍した<small>目安{fzDays}日</small>
            </button>
          )}
          {freezable && freezing && (
            <div className="freeze-panel">
              {i.qty > 1 && <><div className="row">
                <b style={{ fontSize: 14 }}>何{i.unit}冷凍する?</b>
                <div className="stepper" style={{ marginLeft: "auto", background: "#fff" }}>
                  <button onClick={() => setFzN(Math.max(1, n - 1))}>−</button>
                  <input type="number" value={n} readOnly />
                  <span className="unit">/ {i.qty}{i.unit}</span>
                  <button onClick={() => setFzN(Math.min(i.qty, n + 1))}>＋</button>
                </div>
              </div>
              <div className="hint">{n < i.qty ? `残り${i.qty - n}${i.unit}は${S[i.store]}のまま残ります` : "全部冷凍します"}</div></>}
              <FreezeDate at={fzAt} days={fzD || fzDays || 30} onAt={setFzAt} onDays={setFzD} />
              <div className="actions" style={{ marginTop: 10 }}>
                <button className="act" onClick={() => setFreezing(false)}>やめる</button>
                <button className="act freeze-go" onClick={() => { setFreezing(false); onFreeze(i, n, fzAt, Math.max(1, fzD || fzDays || 30)); }}><Ico h={withIcons("🧊", 18)} /> {n}{i.unit}冷凍する</button>
              </div>
            </div>
          )}
      </>
    );

    body = (
      <>
        <div className="sheet-head">
          <div className="big-emoji"><Ico h={emojiOf(i, cats, 44)} /></div>
          <div>
            <div className="nm">{i.name}</div>
            <div className="meta">
              <Ico h={catIcon(c, 14)} /> {c.name}<Tx s={frozen ? " · ❄️ 冷凍中" : i.thawed_at ? " · 解凍済み" : i.opened ? " · 開封済み" : ""} />{i.memo ? " · " + i.memo : ""}
            </div>
          </div>
        </div>
        <div className={"dl " + (frozen && st === "ok" ? "frozen" : st)}>
          <b>{longLabel(i)}</b>
          <div className="r">{sub}{note && <><br />{note}</>}</div>
        </div>
        <div className="tip">
          <b><Ico h={storeIcon(i.store, 18)} /> {S[i.store]}で保存</b>
          {!frozen && !i.opened && moveTo && <span className="warn">⚠ 開封したら <Ico h={storeIcon(moveTo, 16)} /> {S[moveTo]} へ(目安{f!.od}日)</span>}
          {!frozen && i.opened && i.opened_at && f?.od && <span className="ln">開封日 {md(i.opened_at)}・開封後は{f.od}日が目安</span>}
          {frozen && freezeTip(i.name) && <span className="ln"><Ico h={withIcons("💡", 18)} /> {freezeTip(i.name)}</span>}
          {!frozen && (f?.tip ?? CAT_TIP[i.cat]) && <span className="ln"><Ico h={withIcons("💡", 18)} /> {f?.tip ?? CAT_TIP[i.cat]}</span>}
          {!frozen && !i.thawed_at && f && fzDays === 0 && i.cat !== "season" && <span className="ln" style={{ color: "var(--sub)" }}><Ico h={withIcons("❄️", 18)} /> 冷凍には向きません</span>}
          {f && <span className="ln note-src">※日数は目安です。商品の表示を優先してください</span>}
        </div>
        {freezeFirst && freezable && <div className="actions freeze-top">{freezeUi}</div>}
        <div className="block row">
          <b style={{ fontSize: 14 }}>残り{spareCount(i) > 0 && <small className="spare-note">(うち予備{spareCount(i)})</small>}</b>
          <button className="half-btn" onClick={() => onHalf(i)}>½使った</button>
          <div className="stepper" style={{ marginLeft: 8 }}>
            <button onClick={() => onQty(i, Math.round((i.qty - 1) * 100) / 100)}>−</button>
            <span className="qty-v">{fmtQty(i.qty)}</span>
            <span className="unit">{i.unit}</span>
            <button onClick={() => onQty(i, Math.round((i.qty + 1) * 100) / 100)}>＋</button>
          </div>
        </div>
        <PackControls i={i} onQty={onQty} onLowQty={onLowQty} part="pack" />
        {i.store === "room" && (
          <div className="block">
            <b style={{ fontSize: 14 }}><Ico h={withIcons("📍", 18)} /> 常温のどこ?</b>
            <PlacePicker food places={places} value={i.place ?? ""} onChange={(v) => onPlace(i, v)} onAdd={onAddPlace} />
          </div>
        )}
        {/* 買い物リスト関係は1か所に */}
        <div className="block shop-group">
          <b className="sg-h"><Ico h={withIcons("🛒", 16)} /> 買い物リスト</b>
          <button className={"act low full" + (i.low_at ? " on" : "")} onClick={() => onLow(i)}>
            <Tx s={i.low_at ? "残りわずか(タップで解除)" : "そろそろなくなる → リストに入れる"} />
            {!i.low_at && spareCount(i) > 0 && <small>予備{spareCount(i)}{i.unit}あり</small>}
          </button>
          <PackControls i={i} onQty={onQty} onLowQty={onLowQty} part="low" />
        </div>
        <div className="actions">
          {canOpen && <button className="act warn full" onClick={() => onOpen(i)}><Ico h={withIcons("📭", 18)} /> 開封した{moveTo ? `(${S[moveTo]}へ移す)` : ""}</button>}

          {!freezeFirst && freezeUi}
          {frozen && <button className="act thaw full" onClick={() => onThaw(i)}><Ico h={withIcons("💧", 18)} /> 解凍した(冷蔵へ・明日までに使う)</button>}

          <button className="act primary" onClick={() => onDone(i)}>✓ 使い切った</button>
          <button className="act" onClick={() => onEdit(i)}><Ico h={withIcons("✏️", 18)} /> 編集</button>
        </div>
        <button className="del" onClick={() => onDelete(i)}>削除する</button>
      </>
    );
  }

  return <Sheet open={show} onClose={onClose}>{body}</Sheet>;
}
