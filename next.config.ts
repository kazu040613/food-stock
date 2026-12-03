import type { NextConfig } from "next";

const APP_HOST = "kaioki.mj-works.jp";
// 新しいドメインがつながったら true にする(先に true にすると、つながる前にアプリが開けなくなる)
const REDIRECT_TO_APP_HOST = false;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // 本番だけ:古い *.vercel.app のURLで開かれたら新しいURLへ移動する(プレビューは対象外)
  async redirects() {
    if (!REDIRECT_TO_APP_HOST || process.env.VERCEL_ENV !== "production") return [];
    return [
      {
        source: "/:path*",
        has: [{ type: "host", value: "(?<host>.+)\\.vercel\\.app" }],
        destination: `https://${APP_HOST}/:path*`,
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
