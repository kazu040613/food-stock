// 商品情報API(TanaHaru Networks)まわりの、ネットにつながない部分(テストしやすいように分ける)

/** API の動作確認用コード(インストアコードの範囲だが、API が応答を返す) */
export const TEST_CODES = new Set(["2000000000008", "2000000000015", "2000000000022", "2000000000039", "2012345678903", "2000000000009"]);

/** JAN(8桁・13桁)のチェックデジットが正しいか */
export function validJan(code: string): boolean {
  if (!/^(\d{8}|\d{13})$/.test(code)) return false;
  const d = code.split("").map(Number);
  const body = d.slice(0, -1).reverse();
  const sum = body.reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === d[d.length - 1];
}

/** お店独自のコード(総菜・精肉の値札など)。API では検索できないので問い合わせない */
export function isInstore(code: string): boolean {
  if (TEST_CODES.has(code)) return false;
  if (code.length === 13) return /^(02|04|2\d)/.test(code);
  if (code.length === 8) return code.startsWith("2");
  return false;
}

export type ApiProduct = { jan: string; displayName: string; name: string; maker: string; genre: string; updatedAt: string | null };
export type Result =
  | { found: true; name: string; maker: string; genre: string }
  | { found: false; reason: "not_found" | "instore" | "invalid" | "no_key" | "rate_limited" | "error" };

/** API の 200 応答 → アプリで使う形(表示名は「メーカー 商品名」) */
export function fromApi(p: ApiProduct): Result {
  const name = (p.displayName || [p.maker, p.name].filter(Boolean).join(" ")).trim().replace(/\s+/g, " ");
  if (!name) return { found: false, reason: "not_found" };
  return { found: true, name: name.slice(0, 60), maker: (p.maker ?? "").trim(), genre: (p.genre ?? "").trim() };
}

/** API のエラー → アプリで使う形 */
export function fromApiError(status: number, code?: string): Result {
  if (code === "product_not_found" || status === 404) return { found: false, reason: "not_found" };
  if (code === "instore_code") return { found: false, reason: "instore" };
  if (code === "invalid_jan") return { found: false, reason: "invalid" };
  if (code === "rate_limited" || status === 429) return { found: false, reason: "rate_limited" };
  return { found: false, reason: "error" };
}
