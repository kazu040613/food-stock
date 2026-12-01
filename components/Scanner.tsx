"use client";
import Ico from "./Ico";
import { withIcons } from "@/lib/icons";

import { useEffect, useRef, useState } from "react";
import { BrowserMultiFormatReader, type IScannerControls } from "@zxing/browser";
import { BarcodeFormat, DecodeHintType } from "@zxing/library";

const makeReader = () => {
  const hints = new Map();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128,
  ]);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
};

/** カメラ映像にかざして読み取る。使えないときは写真から読み取る */
export default function Scanner({ onResult, onClose }: { onResult: (code: string) => void; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState("");
  const done = useRef(false);
  const cb = useRef(onResult);
  cb.current = onResult;

  useEffect(() => {
    let controls: IScannerControls | null = null;
    let cancelled = false;
    const reader = makeReader();
    const finish = (code: string) => {
      if (done.current) return;
      done.current = true;
      try { navigator.vibrate?.(80); } catch {}
      controls?.stop();
      cb.current(code);
    };
    if (!navigator.mediaDevices?.getUserMedia) {
      setMsg("このブラウザではカメラを使えません。下の「写真から読み取る」を使ってください。");
      return;
    }
    reader
      .decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false },
        videoRef.current!,
        (result) => { if (result) finish(result.getText()); },
      )
      .then((c) => { if (cancelled) c.stop(); else controls = c; })
      .catch((e: Error) => {
        setMsg(
          e?.name === "NotAllowedError"
            ? "カメラが許可されていません。ブラウザの設定でこのサイトのカメラを許可するか、下の「写真から読み取る」を使ってください。"
            : "カメラを起動できませんでした。下の「写真から読み取る」を使ってください。",
        );
      });
    return () => { cancelled = true; controls?.stop(); };
  }, []);

  const fromPhoto = async (file: File) => {
    const url = URL.createObjectURL(file);
    setMsg("読み取り中…");
    try {
      const r = await makeReader().decodeFromImageUrl(url);
      done.current = true;
      cb.current(r.getText());
    } catch {
      setMsg("バーコードが見つかりませんでした。明るい場所で、バーコードを大きめに撮ってください。");
    } finally {
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="scanner">
      <video ref={videoRef} playsInline muted autoPlay />
      <div className="frame" />
      <div className="top"><Ico h={withIcons("📷", 18)} /> バーコードを枠に合わせてください<button onClick={onClose}>閉じる</button></div>
      {msg && <div className="msg">{msg}</div>}
      <div className="bottom">
        <p>うまく読めないときは、少し離して明るい場所で</p>
        <label>
          🖼️ 写真から読み取る
          <input type="file" accept="image/*" capture="environment" hidden
            onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) fromPhoto(f); }} />
        </label>
      </div>
    </div>
  );
}
