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
  /** 定期チェック用(scripts/health.mjs)の合言葉。Cloudflare の Secrets に置く。無ければ health は使えない */
  HEALTH_TOKEN?: string;
}
