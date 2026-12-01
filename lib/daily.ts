// 日用品の分類と、よく使う日用品の候補
import type { Category } from "./types";

export const DAILY_CATS: Category[] = [
  { id: "d_clean", name: "洗剤・掃除", icon: "🧴" },
  { id: "d_paper", name: "紙もの", icon: "🧻" },
  { id: "d_bath", name: "洗面・お風呂", icon: "🪥" },
  { id: "d_med", name: "薬・衛生", icon: "💊" },
  { id: "d_supply", name: "電池・消耗品", icon: "🔋" },
  { id: "d_other", name: "その他", icon: "📦" },
];
export const isDailyCat = (id: string) => id.startsWith("d_");
export const dailyCat = (id: string): Category => DAILY_CATS.find((c) => c.id === id) ?? DAILY_CATS[DAILY_CATS.length - 1];

/** 名前から分類を当てる(キーワードの一部が入っていれば) */
const KEYWORDS: [string, string[]][] = [
  ["d_paper", ["トイレットペーパー", "ティッシュ", "キッチンペーパー", "ペーパータオル", "トイレットロール"]],
  ["d_clean", ["洗剤", "漂白", "柔軟剤", "クリーナー", "スポンジ", "掃除", "カビ", "除菌", "消臭", "ワイパー", "ハイター", "マジックリン", "ジョイ", "キュキュット"]],
  ["d_bath", ["シャンプー", "リンス", "コンディショナー", "トリートメント", "ボディソープ", "石けん", "石鹸", "ハンドソープ", "歯ブラシ", "歯みがき", "歯磨き", "洗顔", "カミソリ", "綿棒", "化粧水"]],
  ["d_med", ["薬", "絆創膏", "ばんそうこう", "マスク", "目薬", "湿布", "消毒", "体温計", "生理用品", "ナプキン", "おむつ", "オムツ", "コンタクト"]],
  ["d_supply", ["電池", "ラップ", "アルミホイル", "ゴミ袋", "ごみ袋", "ポリ袋", "保存袋", "ジップ", "電球", "フィルター", "乾電池"]],
];
export function guessDailyCat(name: string): string | null {
  for (const [id, ws] of KEYWORDS) if (ws.some((w) => name.includes(w))) return id;
  return null;
}

/** よく使う日用品(名前・単位) */
export const DAILY_SUGGEST: [string, string][] = [
  ["トイレットペーパー", "袋"], ["ティッシュ", "箱"], ["キッチンペーパー", "個"], ["食器用洗剤", "本"],
  ["洗濯洗剤", "本"], ["柔軟剤", "本"], ["シャンプー", "本"], ["ボディソープ", "本"], ["歯みがき粉", "本"],
  ["ゴミ袋", "袋"], ["ラップ", "本"], ["乾電池", "個"],
];
export const DAILY_UNITS = ["個", "本", "袋", "箱", "ロール", "枚", "パック"];
export const dailyUnitOf = (name: string) => DAILY_SUGGEST.find(([n]) => n === name)?.[1];

/** 置き場所を作るときの例 */
export const PLACE_EXAMPLES = ["キッチン", "洗面所", "お風呂", "トイレ", "押し入れ", "玄関"];
