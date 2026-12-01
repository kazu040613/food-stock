import type { ReactNode } from "react";

/** 利用規約・プライバシーポリシーの共通レイアウト */
export const SITE = {
  name: "おうち食品ストック",
  operator: "おうち食品ストック 運営者(個人)",
  contact: "", // 公開前に問い合わせ先(メールアドレスなど)を入れる
  updated: "2026年12月2日",
};

export default function Legal({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="legal">
      <a className="legal-back" href="/">‹ アプリへ戻る</a>
      <h1>{title}</h1>
      {children}
      <h2>お問い合わせ</h2>
      <p>{SITE.contact ? <>お問い合わせは {SITE.contact} までお願いします。</> : <>お問い合わせ先は準備中です。それまでは、アプリに招待してくれた人を通じて運営者へご連絡ください。</>}</p>
      <p className="legal-date">制定日:{SITE.updated}<br />運営者:{SITE.operator}</p>
    </main>
  );
}
