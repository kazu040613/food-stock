"use client";
import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";

/** まとめて読み取り:カメラを開いたまま、読むたびに「ピッ」と鳴らして写真を残す */

export type ScanFeedback = { label: string; tone: "new" | "known" | "dup" | "dict" | "pending" };

const makeReader = () => {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 150 });
};

/** 今のカメラ映像を小さなJPEGにする */
const grab = (v: HTMLVideoElement | null): string => {
  if (!v || !v.videoWidth) return "";
  const w = 360, h = Math.round((v.videoHeight / v.videoWidth) * w);
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  c.getContext("2d")?.drawImage(v, 0, 0, w, h);
  try { return c.toDataURL("image/jpeg", 0.6); } catch { return ""; }
};

export default function BulkScanner({ onScan, onExtraPhoto, onClose }: {
  onScan: (code: string, photo: string) => Promise<ScanFeedback>;
  onExtraPhoto: (code: string, photo: string) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState("");
  const [last, setLast] = useState<{ code: string; photo: string; fb: ScanFeedback } | null>(null);
  const [count, setCount] = useState(0);
  const [flash, setFlash] = useState(false);
  const [extraDone, setExtraDone] = useState(false);
  const recent = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const busy = useRef(false);
  const lastCode = useRef("");
  const audio = useRef<AudioContext | null>(null);
  const cb = useRef(onScan); cb.current = onScan;

  const beep = (high: boolean) => {
    try {
      const ctx = audio.current ?? (audio.current = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)());
      if (ctx.state === "suspended") ctx.resume();
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.frequency.value = high ? 1760 : 880; g.gain.value = 0.08;
      o.connect(g); g.connect(ctx.destination); o.start(); o.stop(ctx.currentTime + 0.09);
    } catch {}
    try { navigator.vibrate?.(60); } catch {}
  };

  useEffect(() => {
    let controls: IScannerControls | null = null;
    let cancelled = false;
    if (!navigator.mediaDevices?.getUserMedia) { setMsg("このブラウザではカメラを使えません"); return; }
    makeReader()
      .decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
        videoRef.current!,
        async (result) => {
          if (!result || busy.current) return;
          const code = result.getText();
          const now = Date.now();
          if (code === recent.current.code && now - recent.current.at < 2500) return;   // 同じ物を続けて読んだ
          recent.current = { code, at: now };
          busy.current = true;
          const photo = grab(videoRef.current);
          // 読めた瞬間に知らせる(名前を調べ終わるのを待たない)。同じ商品をかざし続けているときは鳴らさない
          if (lastCode.current !== code) {
            setFlash(true); setTimeout(() => setFlash(false), 180);
            beep(true);
            setLast({ code, photo, fb: { label: "🔍 読み取りました。名前を調べています…", tone: "pending" } }); setExtraDone(false);
          }
          const fb = await cb.current(code, photo);
          // 今表示している商品をかざし続けているだけなら、表示はそのまま(「表も撮る」を押せるように)
          if ((fb.tone === "dup" || fb.tone === "known") && lastCode.current === code) { busy.current = false; return; }
          const fresh = lastCode.current !== code;
          lastCode.current = code;
          if (!fresh) { setFlash(true); setTimeout(() => setFlash(false), 180); beep(fb.tone === "new" || fb.tone === "dict"); }
          if (fb.tone === "new" || fb.tone === "dict") setCount((n) => n + 1);
          setLast({ code, photo, fb }); setExtraDone(false);
          busy.current = false;
        },
      )
      .then((c) => { if (cancelled) c.stop(); else controls = c; })
      .catch((e: Error) => setMsg(e?.name === "NotAllowedError" ? "カメラが許可されていません。設定でこのサイトのカメラを許可してください。" : "カメラを起動できませんでした"));
    return () => { cancelled = true; controls?.stop(); audio.current?.close().catch(() => {}); };
  }, []);

  const extra = () => {
    if (!last) return;
    const p = grab(videoRef.current);
    if (!p) return;
    onExtraPhoto(last.code, p);
    setExtraDone(true); setFlash(true); setTimeout(() => setFlash(false), 180);
    beep(true);
  };

  return (
    <div className="scanner bulk">
      <video ref={videoRef} playsInline muted autoPlay />
      <div className="frame" />
      {flash && <div className="bulk-flash" />}
      <div className="top">
        <span>まとめて読み取り中 <b className="bulk-count">{count}件</b></span>
        <button onClick={onClose}>終わる</button>
      </div>
      {msg && <div className="msg">{msg}</div>}
      <div className="bottom bulk-bottom">
        {last ? (
          <div className={"bulk-last " + last.fb.tone}>
            {last.photo && <img src={last.photo} alt="" />}
            <div className="bulk-info">
              <b>{last.fb.label}</b>
              <small>{last.code}</small>
            </div>
            {(last.fb.tone === "new") && (
              <button className="bulk-extra" onClick={extra} disabled={extraDone}>{extraDone ? "撮りました" : "表も撮る"}</button>
            )}
          </div>
        ) : (
          <p>商品のバーコードを次々に枠へ。読めたら「ピッ」と鳴ります<br />名前は、あとで写真を見ながら入れられます</p>
        )}
      </div>
    </div>
  );
}
