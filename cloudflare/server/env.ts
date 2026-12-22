// Cloudflare の設定(wrangler.jsonc)から渡されるもの
// D1 の型は必要な分だけ自前で書く(テストでは Node の SQLite で同じ形を作る)

export interface D1Result<T = Record<string, unknown>> {
  results: T[];
  meta?: { changes?: number };
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run(): Promise<D1Result>;
}
export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch(statements: D1PreparedStatement[]): Promise<D1Result[]>;
}

export interface Env {
  DB: D1Database;
  /** 商品情報API(TanaHaru Networks)のキー。Cloudflare の Secrets に置く */
  JAN_API_KEY?: string;
  JAN_API_BASE?: string;
  /** "off" にすると商品情報API(保存済みの結果も)を使わず、みんなの辞書だけにする。wrangler.jsonc の vars */
  JAN_API?: string;
  /** 定期チェック用(scripts/health.mjs)の合言葉。Cloudflare の Secrets に置く。無ければ health は使えない */
  HEALTH_TOKEN?: string;
  /** メール送信(Resend)のキー。Cloudflare の Secrets に置く。無ければパスワード再設定のメールは送れない */
  RESEND_API_KEY?: string;
  /** 送り元(例:かいおき <no-reply@mj-works.jp>)。wrangler.jsonc の vars */
  MAIL_FROM?: string;
  /** メールに書くアプリのURL(例:https://kaioki.mj-works.jp)。無ければ届いたリクエストのURL */
  APP_URL?: string;
}
