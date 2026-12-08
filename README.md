# かいおき

家族で使える、食品の期限・ストック管理Webアプリです。

- バーコード読み取り(カメラにかざす / 写真から)
- 賞味期限・消費期限・購入日での管理、開封後の保存方法の案内
- カテゴリ・保存場所ごとの一覧、早めに使いたいものの表示
- 今ある食材で作れるレシピの提案
- アカウント登録、招待リンクで家族と共有、リアルタイム同期

使っている技術:Next.js(React / TypeScript)、Cloudflare Workers(公開・サーバー)、Cloudflare D1(データベース)

---

## しくみ
- 画面:Next.js を OpenNext で Cloudflare Workers に載せている
- サーバー:`cloudflare/worker.ts` が入り口。`/api/...` は `cloudflare/server/` が受ける
  - ログイン・2段階認証(`auth.ts`)、表の読み書きと「自分の家庭の分だけ」の決まり(`rest.ts`)、
    関数(`rpc.ts`)、みんなの辞書(`dict.ts`)、商品情報の中継(`jan.ts`)、期限のお知らせ(`notify.ts`)
- データベース:Cloudflare D1。形は `cloudflare/migrations/` の SQL
- 毎時0分:Cloudflare の Cron Triggers が期限のお知らせを送る
- アプリの画面からは `lib/backend.ts` を通してサーバーとやりとりする

## 更新するとき
`main` に変更が入ると、Cloudflare が自動で公開し直す(`npm run cf:deploy`:組み立て → データベースの変更を適用 → 公開)。
- データベースを変えるときは、`cloudflare/migrations/` に新しい番号の SQL を足す(前のファイルは書き換えない)

## 秘密の鍵(Cloudflare → Workers → kaioki → 設定 → 変数とシークレット)
- `JAN_API_KEY`:商品情報API のキー
- お知らせの鍵(VAPID)はデータベース(`app_config`)の中

## 自分のパソコンで動かす場合(任意)
```bash
npm install
npm run cf:build
npx wrangler d1 migrations apply DB --local
npx wrangler dev                    # http://localhost:8787
```

## テスト
```bash
npm run typecheck
npm test
```

## フォルダ構成
```
app/              画面の入り口・全体のスタイル
components/       画面の部品(登録・ストック・レシピ・スキャナー・設定など)
lib/              食品データ、期限の計算、サーバーとのつなぎ(backend.ts)
cloudflare/       サーバー(server/)とデータベースの形(migrations/)
scripts/          本番の定期チェック、Supabase からのデータ移し(migrate/)
public/           アイコン、ホーム画面用の設定
```

保存方法・目安日数は一般的な目安です。実際の商品のラベル表示を優先してください。
