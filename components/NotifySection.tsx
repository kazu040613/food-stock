"use client";

import { useEffect, useState } from "react";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";
import { currentSub, disablePush, enablePush, isIOS, isStandalone, pushSupported, readSetting, setHour, testPush } from "@/lib/push";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";
const HOURS = Array.from({ length: 18 }, (_, i) => i + 5); // 5時〜22時

/** 設定画面の「お知らせ」:このスマホで受け取るかどうか */
export default function NotifySection({ householdId, toast }: { householdId: string; toast: (html: string) => void }) {
  const [st, setSt] = useState<State>("loading");
  const [hour, setH] = useState(7);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (isIOS() && !isStandalone()) return setSt("ios-install");
      if (!pushSupported()) return setSt("unsupported");
      if (Notification.permission === "denied") return setSt("denied");
      const sub = await currentSub();
      const row = sub ? await readSetting(sub.endpoint) : null;
      if (sub && row?.enabled) { setH(row.hour); setSt("on"); } else setSt("off");
    })();
  }, []);

  const turnOn = async () => {
    setBusy(true);
    try {
      await enablePush(householdId, hour);
      setSt("on");
      toast(`🔔 お知らせをオンにしました<br>毎日${hour}時ごろに届きます`);
    } catch (e) {
      if ((e as Error).message === "denied") { setSt("denied"); toast("通知が許可されませんでした"); }
      else toast("⚠️ オンにできませんでした<br><small>" + String((e as Error).message ?? e) + "</small>");
    } finally { setBusy(false); }
  };
  const turnOff = async () => {
    setBusy(true);
    try { await disablePush(); setSt("off"); toast("お知らせをオフにしました"); } finally { setBusy(false); }
  };
  const changeHour = async (h: number) => {
    setH(h);
    const sub = await currentSub();
    if (sub) { await setHour(sub.endpoint, h); toast(`毎日${h}時ごろに届くようにしました`); }
  };
  const test = async () => {
    setBusy(true);
    try {
      const r = await testPush();
      const bad = r.results.filter((x) => x.status >= 300);
      if (!r.sent) toast("このスマホの登録が見つかりませんでした。一度オフにしてから、もう一度オンにしてください");
      else if (!bad.length) toast(`テストを送りました(${r.sent}台)。数秒で届きます`);
      else toast("⚠️ 通知サーバーに断られました<br><small>" + bad.map((x) => `${x.host} ${x.status} ${x.text}`).join("<br>") + "</small>");
    } catch (e) { toast("⚠️ 送れませんでした<br><small>" + String((e as Error).message ?? e) + "</small>"); }
    finally { setBusy(false); }
  };

  return (
    <div className="notify-box">
      <div className="notify-what">
        <Ico h={iconSvg("clock", 30)} />
        <span>毎日決まった時間に、<b>期限が今日・明日のもの</b>、<b>期限切れ</b>、<b>残りわずか</b>をお知らせします。何もない日は届きません。</span>
      </div>

      {st === "loading" && <div className="hint">確認中…</div>}

      {st === "ios-install" && (
        <div className="notify-steps">
          <b>iPhoneでは、ホーム画面に追加すると使えます</b>
          <ol>
            <li>Safariでこのアプリを開き、下の<b>共有ボタン</b>(四角から矢印)をタップ</li>
            <li><b>「ホーム画面に追加」</b>を選ぶ</li>
            <li>ホーム画面のトマト缶のアイコンから開き、もう一度ここでオンにする</li>
          </ol>
        </div>
      )}

      {st === "unsupported" && <div className="hint">このブラウザはお知らせに対応していません。スマホのブラウザ(iPhoneはSafari)で試してください。</div>}

      {st === "denied" && (
        <div className="hint">
          通知が「許可しない」になっています。スマホの<b>設定 → 通知</b>から、このアプリ(またはブラウザ)の通知を許可してから、もう一度開いてください。
        </div>
      )}

      {(st === "off" || st === "on") && (
        <>
          <label className="notify-hour">
            <span>届く時間</span>
            <select value={hour} onChange={(e) => (st === "on" ? changeHour(Number(e.target.value)) : setH(Number(e.target.value)))}>
              {HOURS.map((h) => <option key={h} value={h}>{h}:00ごろ</option>)}
            </select>
          </label>
          {st === "off" ? (
            <button className="act primary full" disabled={busy} onClick={turnOn}>
              {busy ? "設定中…" : "このスマホでお知らせを受け取る"}
            </button>
          ) : (
            <div className="actions">
              <button className="act" disabled={busy} onClick={test}>テストで送る</button>
              <button className="act" disabled={busy} onClick={turnOff}>オフにする</button>
            </div>
          )}
          {st === "on" && <div className="hint">このスマホで受け取り中です。家族はそれぞれのスマホでオンにしてください。</div>}
        </>
      )}
    </div>
  );
}
