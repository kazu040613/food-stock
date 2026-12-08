// メールを送る(Resend)
// ・RESEND_API_KEY が無いときは送れない(mailReady = false)
// ・送り元(MAIL_FROM)のドメインは Resend で確認済みにしておく
import type { Env } from "./env";
import { ApiError } from "./util";

export const mailReady = (env: Env) => Boolean(env.RESEND_API_KEY);

export async function sendMail(env: Env, to: string, subject: string, text: string) {
  if (!env.RESEND_API_KEY) throw new ApiError("Email sending is not configured", 503, "mail_not_ready");
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM || "かいおき <no-reply@mj-works.jp>", to: [to], subject, text }),
  });
  if (!r.ok) {
    console.error("mail failed", r.status, (await r.text().catch(() => "")).slice(0, 300));
    throw new ApiError("Failed to send email", 502, "mail_failed");
  }
}
