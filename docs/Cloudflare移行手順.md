# Supabase → Cloudflare 移行の手順

ブランチ `claude/tender-meitner-cmkeiu` に、Supabase を使わない版ができています。
切り替えるまで、今のアプリ(main)は Supabase のまま動きます。

## 変わること(使う人から見て)
- 今のメールアドレスとパスワードで、そのままログインできる
- 在庫・家族・買い物リスト・レシピ・辞書・お知らせの登録は全部そのまま
- **2段階認証は登録しなおし**(マサカズだけ)。切り替えたあと、設定 → 2段階認証 からもう一度登録する
- 切り替えの瞬間、全員1回ログアウトになる(もう一度ログインすればOK)
- 家族の変更は「すぐ」ではなく「5秒くらいで」反映される

## 1. 準備(1回だけ)
1. Cloudflare → ストレージとデータベース → D1 → 「データベースを作成」
   - 名前:`kaioki`、場所:アジア太平洋(APAC)
2. できたデータベースの **ID**(英数字とハイフン)を Claude に伝える → `wrangler.jsonc` の `database_id` に入れる
3. Cloudflare → Workers → kaioki → 設定 → 変数とシークレット に `JAN_API_KEY` を追加(Supabase の Edge Functions → Secrets にあるものと同じ値)
4. Cloudflare → Workers → kaioki → 設定 → ビルド の「デプロイ コマンド」を `npm run cf:deploy` にする
   (データベースの形を自動で整えてから公開する)

## 2. 試す(今のアプリはそのまま)
1. Supabase のデータを D1 に写す(下の「データを写す」)
2. ブランチのプレビューURLで開いて、ログイン・在庫・買い物・辞書・管理者用ページを確かめる

## 3. 切り替える
1. もう一度「データを写す」(試している間に増えた分を入れるため。D1 の中身は丸ごと入れ替わる)
2. ブランチを main に入れる → Cloudflare が公開し直す
3. 本番で確かめる:ログイン・お知らせのテスト・管理者用ページ
4. マサカズは2段階認証を登録しなおす
5. 1〜2週間問題がなければ、Supabase のプロジェクトを止める(すぐには消さない)

### 戻し方
main を切り替え前のコミットに戻せば、Supabase 版に戻る(Supabase のデータは切り替えた時点のまま。切り替え後に増えた分は Supabase には入らない)。

## データを写す
1. Supabase の SQL Editor で `scripts/migrate/export.sql` を実行し、結果(1つの JSON)を `dump.json` に保存
   (Supabase の「アクセストークン」があれば、Claude が Management API で実行できる)
2. SQL に変える:`npx tsx scripts/migrate/to-d1.ts dump.json > d1-import.sql`
3. D1 に入れる:`npx wrangler d1 execute kaioki --remote --file d1-import.sql`
   (Cloudflare の「APIトークン」があれば Claude が実行できる)
- `dump.json` と `d1-import.sql` には全員のデータが入っている。終わったら消す(GitHub には入れない)

## 移したもの・移さないもの
| 前(Supabase) | 今(Cloudflare) |
|---|---|
| データベース(Postgres) | D1(SQLite)。形は `cloudflare/migrations/` |
| ログイン(Supabase Auth) | `cloudflare/server/auth.ts`。パスワードはそのまま(初回ログインで新しい形式に作り直す) |
| 2段階認証 | `cloudflare/server/auth.ts`(TOTP)。**登録は移さない** |
| 他の家が見えない決まり(RLS) | `cloudflare/server/rest.ts` で毎回チェック |
| SQL の関数(辞書・管理者用) | `cloudflare/server/rpc.ts`・`dict.ts` |
| Edge Function notify / pg_cron | `cloudflare/server/notify.ts` / Cron Triggers(毎時0分) |
| Edge Function jan | `cloudflare/server/jan.ts` |
| リアルタイム同期 | 5秒ごとに「変わったか」だけ確かめて、変わっていたら読み直す |
