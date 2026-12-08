/** 商品名(内容量・個数の表記)から、箱・パックの入数を読み取る */

export type PackGuess = {
  /** 入数(2以上) */
  size: number;
  /** 中身の数え方(個・袋・本 など) */
  unit: string;
  /** 外の入れ物(箱・パック など) */
  packUnit: string;
  /** true:自動で入れてよい / false:「◯◯入りとして数えますか?」と聞く */
  sure: boolean;
  /** 読み取った部分(画面に「『6個入』から読み取りました」と出す) */
  text: string;
};

/** 中身の数え方。左が表記、右が登録する単位 */
const INNER: Record<string, string> = {
  個: "個", 袋: "袋", 本: "本", 枚: "枚", 食: "食", 包: "包", 缶: "缶", 錠: "錠", 粒: "粒",
  カップ: "個", 連: "個", P: "個", p: "個", パック: "個", 個パック: "個", 本パック: "本", ロール: "ロール",
};
const INNER_RE = "個パック|本パック|カップ|ロール|パック|[個袋本枚食包缶錠粒連Pp]";
/** 重さ・量(この単位がつく数は入数にしない) */
const AMOUNT_RE = /^(mg|kg|g|ml|cc|l|cm|mm|m)/i;

const MIN = 2, MAX = 1000;

type Cand = { size: number; unit: string; packUnit: string; sure: boolean; text: string; at: number };

/** 「120g(20g×6個入)」→ 6個入り。読めないときは null、候補が2つ以上で決められないときは sure:false */
export function parsePack(name: string): PackGuess | null {
  const t = name.normalize("NFKC").replace(/[✕✖╳]/g, "×");
  const cands: Cand[] = [];
  const add = (c: Cand) => {
    if (!Number.isInteger(c.size) || c.size < MIN || c.size > MAX) return;
    cands.push(c);
  };
  const packUnitOf = (s: string) => (/パック|P$|p$/.test(s) ? "パック" : "箱");

  // ① 「×6」「×6個」「×24本」「×6個入」(×のあとの数):中身の数。ただし「×1.5m」のような量は入数にしない
  for (const m of t.matchAll(new RegExp(`(?:[×*]|(?<=[\\d\\s)gGlLmM個本袋枚入])[xX])\\s*(\\d+)\\s*(${INNER_RE})?\\s*(入り?)?`, "g"))) {
    const rest = t.slice((m.index ?? 0) + m[0].length);
    if (!m[2] && (AMOUNT_RE.test(rest) || /^[.\d]/.test(rest))) continue;
    // 「2個×3パック」の「×3パック」:外の入れ物の数なので、中身の数ではない(あとで迷う扱いにする)
    const inner = m[2] ?? "";
    if (/^(パック|P|p)$/.test(inner) && !m[3]) {
      add({ size: Number(m[1]), unit: "個", packUnit: "パック", sure: false, text: m[0].replace(/^[×xX*]\s*/, ""), at: m.index ?? 0 });
      continue;
    }
    add({ size: Number(m[1]), unit: INNER[inner] ?? "個", packUnit: packUnitOf(inner), sure: true, text: m[0].replace(/^[×xX*]\s*/, ""), at: m.index ?? 0 });
  }

  // ② 「6個入」「3食入り」「6個パック」「4連」「3P」
  for (const m of t.matchAll(new RegExp(`(?<![\\d.×xX*])(\\d+)\\s*(${INNER_RE})\\s*(入り?)?`, "g"))) {
    const [all, n, u, iri] = m;
    const at = m.index ?? 0;
    // 「6枚切」「4枚切り」は食パンの厚さ(入数ではない)
    if (u === "枚" && /^切/.test(t.slice(at + all.length))) continue;
    // 「×」のあとの数は①で読んだ
    if (cands.some((c) => c.at <= at && at <= c.at + c.text.length + 2)) continue;
    const packish = /パック|^P$|^p$|^連$/.test(u);
    if (!iri && !packish) {
      // 「12ロール」「5袋」「2本」:入数なのか、ただの数なのか分からない → 聞く
      if (u === "ロール" || u === "袋" || u === "本" || u === "個" || u === "枚" || u === "包" || u === "食") {
        add({ size: Number(n), unit: INNER[u] ?? u, packUnit: u === "ロール" ? "パック" : "箱", sure: false, text: all, at });
      }
      continue;
    }
    add({ size: Number(n), unit: INNER[u] ?? "個", packUnit: packish ? "パック" : "箱", sure: true, text: all, at });
  }

  if (!cands.length) return null;
  cands.sort((a, b) => a.at - b.at);
  // 同じ数を2回読んだだけ(「6個入×6」など)なら1つにまとめる
  const sizes = new Set(cands.map((c) => c.size));
  const best = cands.find((c) => c.sure) ?? cands[0];
  const sure = sizes.size === 1 && cands.every((c) => c.sure);
  return { size: best.size, unit: best.unit, packUnit: best.packUnit, sure, text: best.text.trim() };
}

/** 中が小分けになっていることが多い商品(「小分けありますか?」を目立たせる) */
export const oftenSmallPacks = (name: string) =>
  /の素|ルー|ルウ|カレー|シチュー|ふりかけ|スープ|みそ汁|味噌汁|お茶漬け|ティーバッグ|ティーパック|スティック|ドリップ|個包装|小袋|納豆|ヨーグルト|カイロ|入浴剤/.test(name.normalize("NFKC"));
