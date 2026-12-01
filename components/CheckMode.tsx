"use client";
import { withIcons } from "@/lib/icons";
import Tx from "./Tx";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";

import { useState } from "react";
import {
  badge, canFreeze, checkTargets, daysSince, emojiOf, storeIcon, intervalOf, isUrgent, lastCheck, longLabel, qtyText,
  PLACE_NAME, S, SI, status, STORES,
} from "@/lib/logic";
import type { Category, Household, Item, Store } from "@/lib/types";

export type CheckAction = "keep" | "gone" | "one" | "half" | "freeze" | "low";
type Done = { before: Item; action: CheckAction };

const LABEL: Record<CheckAction, string> = { keep: "まだある", gone: "もうない", one: "−1", half: "½使った", freeze: "冷凍した", low: "そろそろなくなる" };

/** ストック確認モード:1枚ずつ「まだある / もうない」で片付ける */
export default function CheckMode({ household, items, cats, initialPlace, onClose, onAction, onUndo, onFinish }: {
  household: Household; items: Item[]; cats: Category[]; initialPlace: Store | "all" | null;
  onClose: () => void;
  onAction: (it: Item, a: CheckAction) => void;
  onUndo: (before: Item, a: CheckAction) => void;
  onFinish: (places: Store[]) => void;
}) {
  const [place, setPlace] = useState<Store | "all" | null>(initialPlace);
  const [queue, setQueue] = useState<Item[]>(() => (initialPlace ? checkTargets(household, items, initialPlace) : []));
  const [idx, setIdx] = useState(0);
  const [history, setHistory] = useState<Done[]>([]);

  const start = (p: Store | "all") => {
    setPlace(p); setQueue(checkTargets(household, items, p)); setIdx(0); setHistory([]);
  };
  const act = (a: CheckAction) => {
    const it = queue[idx];
    onAction(it, a);
    setHistory((h) => [...h, { before: it, action: a }]);
    setIdx((n) => n + 1);
  };
  const back = () => {
    const last = history[history.length - 1];
    if (!last) return;
    onUndo(last.before, last.action);
    setHistory((h) => h.slice(0, -1));
    setIdx((n) => Math.max(0, n - 1));
  };
  const finish = () => {
    onFinish(place === "all" ? STORES : place ? [place] : []);
    onClose();
  };

  /* ----- 場所を選ぶ ----- */
  if (!place) {
    return (
      <div className="checkmode">
        <div className="cm-top"><b><Ico h={withIcons("🧹", 18)} /> ストック確認</b><button onClick={onClose}>閉じる</button></div>
        <p className="cm-lead">どこを確認しますか?期限が近いものと、しばらく確認していないものが出てきます。</p>
        <div className="cm-places">
          {STORES.map((s) => {
            const n = checkTargets(household, items, s).length;
            const ago = daysSince(lastCheck(household, s));
            const due = items.some((i) => i.store === s) && ago >= intervalOf(household, s);
            return (
              <button key={s} className={"cm-place" + (due ? " due" : "")} onClick={() => start(s)} disabled={!n}>
                <span className="e"><Ico h={storeIcon(s, 22)} /></span>
                <span className="t"><b>{PLACE_NAME[s]}</b>
                  <small>{household.check_log?.[s] ? `前回 ${ago === 0 ? "今日" : ago + "日前"}` : "まだ確認していません"}・{intervalOf(household, s)}日ごと</small></span>
                <span className="n">{n ? `${n}品` : "なし"}</span>
              </button>
            );
          })}
          <button className="cm-place all" onClick={() => start("all")} disabled={!checkTargets(household, items, "all").length}>
            <span className="e"><Ico h={withIcons("🏠", 22)} /></span><span className="t"><b>ぜんぶ</b><small>すべての場所をまとめて</small></span>
            <span className="n">{checkTargets(household, items, "all").length}品</span>
          </button>
        </div>
      </div>
    );
  }

  const title = place === "all" ? "ぜんぶ" : PLACE_NAME[place];

  /* ----- おわり ----- */
  if (idx >= queue.length) {
    const count = (a: CheckAction) => history.filter((h) => h.action === a).length;
    const cleaned = count("gone");
    return (
      <div className="checkmode">
        <div className="cm-top"><b><Ico h={withIcons("🧹", 18)} /> {title}の確認</b>{history.length > 0 && <button onClick={back}>↩ 1つ戻る</button>}</div>
        <div className="cm-done">
          <div className="big"><Ico h={withIcons("✨", 64)} /></div>
          <h2>{queue.length ? "確認おわり!" : "確認するものはありません"}</h2>
          {queue.length > 0 && (
            <p>{queue.length}品を確認しました{cleaned ? `(${cleaned}品を片付け)` : ""}
              {count("freeze") ? `・${count("freeze")}品を冷凍` : ""}
              {count("low") ? `・${count("low")}品を残りわずかに` : ""}</p>
          )}
          <button className="save" onClick={finish}>完了</button>
        </div>
      </div>
    );
  }

  /* ----- カード ----- */
  const it = queue[idx];
  const [b, sm] = badge(it);
  return (
    <div className="checkmode">
      <div className="cm-top">
        <b><Ico h={withIcons("🧹", 18)} /> {title}の確認</b>
        <span className="cm-prog">{idx + 1} / {queue.length}</span>
        <button onClick={onClose}>中断</button>
      </div>
      <div className="cm-bar"><i style={{ width: `${(idx / queue.length) * 100}%` }} /></div>

      <div className={"cm-card " + status(it)}>
        <div className="cm-emoji"><Ico h={emojiOf(it, cats, 64)} /></div>
        <div className="cm-name">{it.name}</div>
        <div className="cm-meta"><Ico h={storeIcon(it.store, 14)} /> {S[it.store]} ・ 残り {qtyText(it)}<Tx s={it.low_at ? " ・ 🛒残りわずか" : ""} /></div>
        <div className={"cm-dl " + status(it)}><b>{b}</b><small>{sm}</small></div>
        <div className="cm-label">{longLabel(it)}</div>
        {isUrgent(it) && <div className="cm-why"><Ico h={withIcons("⏰", 18)} /> 期限が近いので出てきました</div>}
      </div>

      <div className="cm-acts">
        <button className="cm-keep" onClick={() => act("keep")}>👍 {LABEL.keep}</button>
        <button className="cm-gone" onClick={() => act("gone")}>🗑 {LABEL.gone}</button>
        {it.qty > 1 && <button onClick={() => act("one")}>{LABEL.one}</button>}
        {it.qty > 0.5 && <button onClick={() => act("half")}>{LABEL.half}</button>}
        {canFreeze(it) && <button className="cm-freeze" onClick={() => act("freeze")}><Ico h={withIcons("🧊", 18)} /> {LABEL.freeze}</button>}
        {!it.low_at && <button className="cm-low" onClick={() => act("low")}><Ico h={withIcons("🛒", 18)} /> {LABEL.low}</button>}
      </div>
      <div className="cm-foot">
        {history.length > 0 ? <button onClick={back}>↩ 1つ戻る</button> : <span />}
        <button onClick={() => setIdx(queue.length)}>残りをとばして終わる</button>
      </div>
    </div>
  );
}
