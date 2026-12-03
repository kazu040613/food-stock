"use client";

import { useEffect, useRef, useState } from "react";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";
import { currentSub, disablePush, enablePush, isIOS, isStandalone, listMySubs, pushSupported, readSetting, removeSub, setHour, tagDevice, testPush, type MySub } from "@/lib/push";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";
const MIN_H = 5, MAX_H = 22; // 5時〜22時
const PRESETS: [string, number][] = [["朝", 7], ["昼", 12], ["夕方", 17], ["夜", 21]];
const period = (h: number) => (h <= 10 ? "朝" : h <= 13 ? "昼" : h <= 16 ? "午後" : h <= 18 ? "夕方" : "夜");

/** 設定画面の「お知らせ」:このスマホで受け取るかどうか */
export default function NotifySection({ householdId, toast }: { householdId: string; toast: (html: string) => void }) {
  const [st, setSt] = useState<State>("loading");
  const [hour, setH] = useState(7);
  const [busy, setBusy] = useState(false);
  const [subs, setSubs] = useState<MySub[]>([]);
  const [myEp, setMyEp] = useState("");
  const [delId, setDelId] = useState("");
  const loadSubs = async () => { try { setSubs(await listMySubs()); } catch {} };

  useEffect(() => {
    (async () => {
      if (isIOS() && !isStandalone()) return setSt("ios-install");
      if (!pushSupported()) return setSt("unsupported");
      if (Notification.permission === "denied") return setSt("denied");
      const sub = await currentSub();
      const row = sub ? await readSetting(sub.endpoint) : null;
      if (sub) setMyEp(sub.endpoint);
      if (sub && row?.enabled) { setH(row.hour); setSt("on"); await tagDevice(sub.endpoint); } else setSt("off");
      loadSubs();
    })();
  }, []);

  const turnOn = async () => {
    setBusy(true);
    try {
      await enablePush(householdId, hour);
      setSt("on"); const s2 = await currentSub(); if (s2) setMyEp(s2.endpoint); loadSubs();
      toast(`🔔 お知らせをオンにしました<br>毎日${hour}時ごろに届きます`);
    } catch (e) {
      if ((e as Error).message === "denied") { setSt("denied"); toast("通知が許可されませんでした"); }
      else toast("⚠️ オンにできませんでした<br><small>" + String((e as Error).message ?? e) + "</small>");
    } finally { setBusy(false); }
  };
  const turnOff = async () => {
    setBusy(true);
    try { await disablePush(); setSt("off"); toast("お知らせをオフにしました"); loadSubs(); } finally { setBusy(false); }
  };
  // 時間を変えたら、少し待ってから保存(+/−を続けて押しても保存は1回)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pickHour = (h: number) => {
    const v = Math.min(MAX_H, Math.max(MIN_H, h));
    setH(v);
    if (st !== "on") return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(async () => {
      const sub = await currentSub();
      if (sub) { await setHour(sub.endpoint, v); toast(`毎日${v}時ごろに届くようにしました`); }
    }, 700);
  };
  const test = async () => {
    setBusy(true);
    try {
      const r = await testPush();
      const bad = r.results.filter((x) => x.status >= 300);
      if (!r.sent) toast("このスマホの登録が見つかりませんでした。一度オフにしてから、もう一度オンにしてください");
      else if (!bad.length) toast(r.sent > 1 ? `テストを送りました(あなたの登録${r.sent}件すべてに)。数秒で届きます` : "テストを送りました。数秒で届きます");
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
          <div className="notify-time">
            <div className="nt-label">届く時間</div>
            <div className="nt-pick">
              <button className="nt-btn" aria-label="1時間早く" disabled={hour <= MIN_H} onClick={() => pickHour(hour - 1)}>−</button>
              <div className="nt-val">
                <small>{period(hour)}</small>
                <b>{hour}<span>:00</span></b>
                <small>ごろ</small>
              </div>
              <button className="nt-btn" aria-label="1時間遅く" disabled={hour >= MAX_H} onClick={() => pickHour(hour + 1)}>＋</button>
            </div>
            <div className="nt-presets">
              {PRESETS.map(([l, h]) => (
                <button key={h} className={"nt-chip" + (hour === h ? " on" : "")} onClick={() => pickHour(h)}>
                  {l}<small>{h}:00</small>
                </button>
              ))}
            </div>
          </div>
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
          {subs.length > 0 && (
            <div className="sub-list">
              <div className="sub-head">このアカウントの受け取り先<span>{subs.length}件</span></div>
              {subs.map((x) => {
                const mine = x.endpoint === myEp;
                const name = x.device ?? (x.endpoint.includes("apple.com") ? "iPhone/iPad/Mac(以前の登録)" : "Android/パソコン(以前の登録)");
                const d = new Date(x.created_at);
                return (
                  <div key={x.id} className={"sub-row" + (mine ? " mine" : "")}>
                    <div className="sub-main">
                      <b>{name}</b>
                      <small>{d.getMonth() + 1}/{d.getDate()}に登録・{x.hour}時ごろ</small>
                    </div>
                    {mine ? <span className="sub-me">この端末</span> : (
                      <button className={"sub-del" + (delId === x.id ? " sure" : "")} disabled={busy} onClick={async () => {
                        if (delId !== x.id) { setDelId(x.id); return; }
                        setBusy(true); await removeSub(x.id); setDelId(""); await loadSubs(); setBusy(false); toast("受け取り先を消しました");
                      }}>{delId === x.id ? "本当に消す" : "消す"}</button>
                    )}
                  </div>
                );
              })}
              <div className="hint">使っていない端末や、古いURLのアプリの登録は消してください。消しても、その端末でもう一度オンにすれば戻せます。</div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
