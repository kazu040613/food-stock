"use client";
import Ico from "./Ico";
import Spinner from "./Spinner";
import { iconSvg } from "@/lib/icons";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/backend";
import { ja } from "./Auth";

/** 確認メールのリンク(/confirm?next=...#合言葉)から開く画面。開いたらすぐ確認して、アプリへ進む */
export default function ConfirmEmail() {
  const [state, setState] = useState<"busy" | "done" | "bad">("busy");
  const [err, setErr] = useState("");
  const [next, setNext] = useState("/");
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = window.location.hash.replace(/^#/, "");
    const n = new URLSearchParams(window.location.search).get("next") ?? "/";
    const to = /^\/(touroku)?(\?(invite|c)=[A-Za-z0-9_-]{1,40})?$/.test(n) ? n : "/";
    setNext(to);
    // 合言葉をアドレス欄・履歴に残さない
    window.history.replaceState(null, "", window.location.pathname);
    if (!token) { setState("bad"); return; }
    api.auth.confirmEmail(token).then((r) => {
      if (r.error) {
        setErr(/invalid or has expired/i.test(r.error.message) ? "" : ja(r.error.message));
        setState("bad");
        return;
      }
      setState("done");
      setTimeout(() => window.location.replace(to), 1200);
    });
  }, []);

  return (
    <div className="center">
      <div className="card auth">
        <div className="logo"><Ico h={iconSvg("can", 56)} /></div>
        <h1>メールアドレスの確認</h1>
        {state === "busy" && <Spinner />}
        {state === "done" && <div className="info">確認できました。登録が完了しました。アプリを開きます…</div>}
        {state === "bad" && (
          <>
            <div className="err">{err || "このリンクは使えません。期限(24時間)が過ぎたか、すでに使われています。"}</div>
            <p className="auth-note">すでに確認がすんでいれば、そのままログインできます。まだのときは、ログイン画面でメールアドレスとパスワードを入れると「確認メールをもう一度送る」が出ます。</p>
            <a className="save" href={next} style={{ display: "block", textAlign: "center" }}>ログイン画面へ</a>
          </>
        )}
      </div>
    </div>
  );
}
