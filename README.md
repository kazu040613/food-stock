# おうち食品ストック

家族で使える、食品の期限・ストック管理Webアプリです。

- バーコード読み取り(カメラにかざす / 写真から)
- 賞味期限・消費期限・購入日での管理、開封後の保存方法の案内
- カテゴリ・保存場所ごとの一覧、早めに使いたいものの表示
- 今ある食材で作れるレシピの提案
- アカウント登録、招待リンクで家族と共有、リアルタイム同期

使っている技術:Next.js(React / TypeScript)、Supabase(ログイン・データベース)、Vercel(公開)

---

## はじめての公開手順

### 1. GitHub にコードを置く
1. `food-stock` リポジトリ(Private)を開く
2. 「Add file」→「Upload files」
3. このフォルダの**中身**(`app` `components` `lib` `public` `supabase` フォルダと、`package.json` などのファイル)をドラッグ&ドロップ
   - `node_modules` や `.next` フォルダがあっても入れないでください
4. 下の「Commit changes」を押す

### 2. Supabase の準備
1. supabase.com で新しいプロジェクトを作る(Region:Northeast Asia (Tokyo))
2. 「Authentication」→「Sign In / Providers」→「Email」で **Confirm email をオフ**にして保存
3. 「Project Settings」→「Integrations」→ GitHub でこのリポジトリをつなぎ、「Deploy to production」をオン
   - `supabase/migrations/` の SQL が自動で適用されます(手動なら SQL Editor に貼って Run)
4. 「Connect」ボタン(または Project Settings → API Keys)で次の2つを控える
   - Project URL(`https://xxxx.supabase.co`)
   - Publishable key(`sb_publishable_...`。古い画面では anon public)

> ⚠️ secret key(service_role)とデータベースのパスワードは、どこにも貼らないでください。

### 3. Vercel で公開
1. vercel.com に GitHub でログイン(Hobby プラン)
2. 「Add New」→「Project」→ `food-stock` を「Import」
3. 「Environment Variables」に2つ追加

   | Name | Value |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Supabase の Project URL |
   | `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase の Publishable key |

4. 「Deploy」を押す → `https://food-stock-xxxx.vercel.app` のようなURLができる

### 4. Supabase に URL を登録
「Authentication」→「URL Configuration」→「Site URL」に Vercel のURLを入れて保存

### 5. スマホで使う
- iPhone:Safari で開く →「共有」→「ホーム画面に追加」
- Android:Chrome で開く → メニュー →「ホーム画面に追加」
- バーコード読み取りで「カメラを許可」と聞かれたら許可

### 6. 家族を招待
アプリ右上の ⚙️ →「家族を招待」の「送る」で招待リンクを送る。
家族がリンクを開いてアカウントを作ると、同じ世帯に入ります。

---

## 更新するとき
`main` に変更が入ると、自動で反映されます。
- 画面(コード):Vercel が公開し直す(1〜2分)
- データベース:Supabase が `supabase/migrations/` の新しい SQL を適用する

## 自分のパソコンで動かす場合(任意)
```bash
npm install
cp .env.local.example .env.local   # 中身を自分の値に書き換える
npm run dev                         # http://localhost:3000
```

## フォルダ構成
```
app/            画面の入り口・全体のスタイル
components/     画面の部品(登録・ストック・レシピ・スキャナー・設定など)
lib/            食品データ、期限の計算、Supabase の接続
public/         アイコン、ホーム画面用の設定
supabase/       データベースの変更(migrations/ に SQL を時系列で追加)
```

保存方法・目安日数は一般的な目安です。実際の商品のラベル表示を優先してください。
