// お知らせの中身を作る部分(Deno でも Node でも動く、外部ライブラリなし)

export type DigestItem = { name: string; due: string | null; low_at: string | null; qty: number };

/** 日本時間の「今日」「明日」「今の時」 */
export function jstNow(now = new Date()) {
  const j = new Date(now.getTime() + 9 * 3600 * 1000);
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const tomorrow = new Date(j.getTime() + 24 * 3600 * 1000);
  return { today: day(j), tomorrow: day(tomorrow), hour: j.getUTCHours() };
}

const list = (names: string[], max = 3) =>
  names.length <= max ? names.join("、") : `${names.slice(0, max).join("、")} ほか${names.length - max}品`;

/** 急ぐもの(期限切れ・今日・明日)と残りわずかから、お知らせの文を作る。何もなければ null */
export function buildDigest(items: DigestItem[], today: string, tomorrow: string) {
  const stock = items.filter((i) => Number(i.qty) > 0);
  const expired = stock.filter((i) => i.due && i.due < today).map((i) => i.name);
  const todays = stock.filter((i) => i.due === today).map((i) => i.name);
  const tom = stock.filter((i) => i.due === tomorrow).map((i) => i.name);
  const low = stock.filter((i) => i.low_at).map((i) => i.name);
  const lines: string[] = [];
  if (todays.length) lines.push(`今日まで:${list(todays)}`);
  if (tom.length) lines.push(`明日まで:${list(tom)}`);
  if (expired.length) lines.push(`期限切れ:${list(expired)}`);
  if (low.length) lines.push(`残りわずか:${list(low)}`);
  if (!lines.length) return null;
  const urgent = todays.length + tom.length + expired.length;
  const title = urgent ? `早めに使いたいものが${urgent}品あります` : "買い足したいものがあります";
  return { title, body: lines.join("\n") };
}
