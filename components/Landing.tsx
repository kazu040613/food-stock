"use client";
import { useRef, useState } from "react";
import Auth from "./Auth";
import Ico from "./Ico";
import { iconSvg } from "@/lib/icons";

const FEATURES: [string, string, string][] = [
  ["camera", "バーコードで登録", "カメラにかざすと、みんなで育てる辞書から名前が入ります。まだない商品も、一度名前を入れれば次からは自動です。"],
  ["clock", "期限をお知らせ", "期限が近い物を、決めた時間にスマホへお知らせ。早めに使いたい物もひと目で分かります。"],
  ["home", "家族でいっしょに", "招待リンクを送るだけ。同じストックと買い物リストを、みんなで見て直せます。"],
  ["toiletpaper", "日用品もまとめて", "洗剤やトイレットペーパーも管理。残りが少なくなったら買い物リストへ。"],
];
const QA: [string, string][] = [
  ["お金はかかりますか?", "無料で使えます。"],
  ["アプリのインストールは必要ですか?", "いりません。このページからそのまま使えます。ホーム画面に追加すると、アプリのように開けます。"],
  ["ほかの人に中身を見られませんか?", "在庫や買い物リストを使えるのは、同じ家庭のメンバーだけです。くわしくはプライバシーポリシーをご覧ください。"],
  ["やめたくなったら?", "設定からいつでもアカウントを削除できます。"],
];

/** はじめて来た人への紹介ページ(ログインしていないときの / )。下にログイン・登録の欄がある */
export default function Landing() {
  const [start, setStart] = useState<"login" | "signup">("signup");
  const form = useRef<HTMLElement>(null);
  const go = (m: "login" | "signup") => {
    setStart(m);
    form.current?.scrollIntoView({ behavior: "smooth" });
  };
  return (
    <main className="lp">
      <header className="lp-top">
        <b><Ico h={iconSvg("can", 28)} />かいおき</b>
        <button onClick={() => go("login")}>ログイン</button>
      </header>
      <section className="lp-hero">
        <h1>「あれ、まだあった?」を<br />なくそう。</h1>
        <p>家にある食品と日用品の、残りと期限を<br />家族みんなで見られるアプリです。</p>
        <button className="save" onClick={() => go("signup")}>無料ではじめる</button>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/lp-stock.png" width={390} height={760} alt="かいおきのストック画面。期限が近い食品が並んでいる" />
      </section>
      <section>
        <h2>できること</h2>
        <ul className="lp-features">
          {FEATURES.map(([icon, t, d]) => (
            <li key={t} className="card"><Ico h={iconSvg(icon, 36)} /><div><h3>{t}</h3><p>{d}</p></div></li>
          ))}
        </ul>
      </section>
      <section>
        <h2>ホーム画面に追加すると便利</h2>
        <div className="card lp-how">
          <h3>iPhone(Safari)</h3>
          <p>共有ボタン →「ホーム画面に追加」。期限のお知らせを受け取るには、この追加が必要です。</p>
          <h3>Android(Chrome)</h3>
          <p>右上のメニュー →「ホーム画面に追加」</p>
        </div>
      </section>
      <section>
        <h2>よくある質問</h2>
        <div className="card lp-qa">
          {QA.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
        </div>
      </section>
      <section ref={form} className="lp-form"><Auth key={start} hasInvite={false} start={start} /></section>
    </main>
  );
}
