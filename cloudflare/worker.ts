// Cloudflare Workers の入り口
// ・/api/... はサーバーのプログラム(cloudflare/server)が受ける
// ・それ以外の画面は Next.js(OpenNext が作った .open-next/worker.js)が受ける
// ・毎時0分(Cron Triggers):期限のお知らせを送る・古い記録をおそうじ
import type { Env } from "./server/env";
import { handleApi } from "./server/api";
import { cleanup, runCron } from "./server/notify";
// @ts-ignore ビルドのときに作られるファイル
import { default as nextHandler } from "../.open-next/worker.js";

type Ctx = { waitUntil(p: Promise<unknown>): void };

export default {
  async fetch(req: Request, env: Env, ctx: Ctx) {
    if (new URL(req.url).pathname.startsWith("/api/")) return handleApi(req, env);
    return nextHandler.fetch(req, env, ctx);
  },
  async scheduled(_event: unknown, env: Env, ctx: Ctx) {
    ctx.waitUntil((async () => {
      await runCron(env.DB).catch((e) => console.error("cron failed", e));
      await cleanup(env.DB).catch((e) => console.error("cleanup failed", e));
    })());
  },
};
