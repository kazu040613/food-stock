// サーバーの共通部品

/** アプリに返すエラー(Supabase のときと同じく message と code を持つ) */
export class ApiError extends Error {
  constructor(message: string, public status = 400, public code?: string, public hint?: string) {
    super(message);
  }
}
export const forbidden = (m = "admin only") => new ApiError(m, 403, "42501");

export const nowIso = () => new Date().toISOString();
export const uuid = () => crypto.randomUUID();
export const isUuid = (s: unknown): s is string =>
  typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);

/** 日本時間の「今日」 */
export const jstToday = (d = new Date()) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

/** 名前を比べるための形(全角/半角・大文字/小文字・空白の違いをそろえる) */
export const nkey = (s: string) => s.normalize("NFKC").replace(/\s+/g, "").toLowerCase();
export const nfkc = (s: string | null | undefined) => (s == null ? s : s.normalize("NFKC"));

export const isJanLike = (code: unknown): code is string => typeof code === "string" && /^[0-9]{8,14}$/.test(code);

export function json(data: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

/** 安全な乱数で、指定した文字から n 文字 */
export function randomFrom(alphabet: string, n: number) {
  const b = crypto.getRandomValues(new Uint8Array(n));
  let s = "";
  for (const x of b) s += alphabet[x % alphabet.length]; // 32 / 16 文字なのでかたよりなし
  return s;
}

export const b64u = {
  enc(buf: ArrayBuffer | Uint8Array) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let s = "";
    for (const x of u) s += String.fromCharCode(x);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  dec(s: string) {
    const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
    return Uint8Array.from(t, (c) => c.charCodeAt(0));
  },
};

export async function sha256hex(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

/** 長さに関係なく同じ時間で比べる */
export function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a[i] ^ b[i];
  return r === 0;
}
