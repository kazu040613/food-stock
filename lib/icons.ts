// オリジナルアイコン(ほっこり手描き風)。48×48 の中に描く。
// iconSvg(id) で SVG の文字列、<Icon id=… /> で表示。

const K = "#3a332c"; // ふち線
const LEAF = "#4f9a5e";
const W = 2.2;

const p = (d: string, fill = "none") => `<path d="${d}" fill="${fill}" stroke="${K}" stroke-width="${W}"/>`;
const t = (d: string, color = K) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="1.6"/>`;
const lf = (d: string, color = LEAF) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="2.6"/>`;
const fat = (d: string, color: string, w = 6) => `<path d="${d}" fill="none" stroke="${K}" stroke-width="${w + 4.4}"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${w}"/>`;
const c = (cx: number, cy: number, r: number, fill = "none") => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${K}" stroke-width="${W}"/>`;
const e = (cx: number, cy: number, rx: number, ry: number, fill = "none") => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${K}" stroke-width="${W}"/>`;
const r = (x: number, y: number, w: number, h: number, fill = "none", rx = 2) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${K}" stroke-width="${W}"/>`;
const dot = (cx: number, cy: number, rr = 1.3, fill = K) => `<circle cx="${cx}" cy="${cy}" r="${rr}" fill="${fill}"/>`;

// 色
const RED = "#e8604c", ORANGE = "#f08a3c", YELLOW = "#f5c94e", GREEN = "#9ccc7e", DGREEN = "#6aa86a", BROWN = "#b5774a",
  TAN = "#e3a66b", CREAM = "#fff3dc", WHITE = "#ffffff", BLUE = "#8cc7e8", DBLUE = "#5b93c7", PURPLE = "#c7b3e6", PINK = "#f2a3b6",
  GRAY = "#c9c2b4", DGRAY = "#8c8a86", BEIGE = "#e9b878", LBEIGE = "#fbe6c2", SOY = "#6b3d2a", SALMON = "#f6a27a", MEAT = "#e98b8b";

/* ---------- 共通の形 ---------- */
const bottle = (body: string, cap: string, label?: string) =>
  p("M18 19c0-3 2-4 3-5v-2h6v2c1 1 3 2 3 5v19c0 1-1 2-2 2h-8c-1 0-2-1-2-2z", body) + r(20.5, 8, 7, 4, cap, 1.5) + (label ? r(18, 25, 12, 7, label, 0) : "");
const squeeze = (body: string, cap: string) => p("M17 22c0-5 3-8 7-8s7 3 7 8l-1 17c0 1-1 2-2 2h-8c-1 0-2-1-2-2z", body) + p("M21 14l1-5h4l1 5", cap);
const can = (body: string, label: string, mark = "") =>
  p("M13 15v20c0 2.5 5 4.5 11 4.5s11-2 11-4.5V15", body) + e(24, 15, 11, 4, GRAY) + p("M13 21c0 2.5 5 4.5 11 4.5s11-2 11-4.5v9c0 2.5-5 4.5-11 4.5s-11-2-11-4.5z", label) + mark;
const jug = (body: string, cap: string) =>
  p("M14 18c0-3 3-5 6-5h7l7 6v19c0 1-1 2-2 2H16c-1 0-2-1-2-2z", body) + r(16, 8, 8, 5, cap, 1.5) + p("M27 13h3c2 0 4 2 4 4v3h-3v-2c0-1-1-2-2-2h-2z", WHITE);
const pump = (body: string, cap: string) =>
  p("M16 21c0-3 2-4 4-4h8c2 0 4 1 4 4v17c0 1-1 2-2 2H18c-1 0-2-1-2-2z", body) + p("M21 17v-5h6v5M27 12h6v3", cap) + t("M20 27h8");
const bowl = (inside: string) => inside + p("M8 24h32c0 9-7 15-16 15S8 33 8 24z", "#f3dfc4") + t("M15 31h18", "#c9a77e");
const plate = (food: string) => e(24, 31, 18, 8, WHITE) + e(24, 30.5, 12, 4.5, "#f6f1e6") + food;
const pot = (inside: string) => inside + p("M9 21h30v12c0 4-3 6-7 6H16c-4 0-7-2-7-6z", "#9aa8b6") + p("M9 23H5M39 23h4") + r(20, 15, 8, 3, "#9aa8b6", 1.5);
const pan = (food: string) => food + p("M6 26h28c0 6-5 10-11 10h-6c-6 0-11-4-11-10z", "#7d7a75") + p("M34 28l9-3", undefined);
const box = (fill: string) => p("M10 18l14-7 14 7v16l-14 7-14-7z", fill) + p("M10 18l14 7 14-7M24 25v16");

/* ---------- アイコン ---------- */
export const ICONS: Record<string, string> = {
  // 野菜・果物
  cabbage: c(24, 26, 15, GREEN) + t("M24 11c-6 5-7 13-2 22M24 11c6 5 7 13 2 22M12 22c6 1 10 5 12 11M36 22c-6 1-10 5-12 11"),
  lettuce: p("M10 28c-2-7 3-14 8-14 2-3 10-3 12 0 5 0 10 7 8 14-1 6-7 10-14 10S11 34 10 28z", "#b9df8f") + t("M24 16v20M24 24l-7-5M24 28l7-6M24 32l-8-3"),
  hakusai: p("M17 40c-4-6-5-16-2-25 2-5 5-7 9-7s7 2 9 7c3 9 2 19-2 25z", "#f4f7e8") + p("M15 15c2-5 5-7 9-7s7 2 9 7c1 4 1 7 0 9-3-2-6-3-9-3s-6 1-9 3c-1-2-1-5 0-9z", GREEN) + t("M24 21v18"),
  tomato: c(24, 27, 14, RED) + lf("M24 15l-4-4M24 15l5-3M24 15l-7 1M24 15l7 2M24 15v-5"),
  cucumber: fat("M12 36L36 12", DGREEN, 8) + dot(18, 28, 1, "#dff0c8") + dot(24, 23, 1, "#dff0c8") + dot(29, 18, 1, "#dff0c8") + lf("M36 12l3-3"),
  eggplant: p("M27 16c6 2 9 8 7 15-2 7-9 10-15 8-5-2-7-8-4-13 2-4 4-5 6-7 1-2 3-3 6-3z", "#7e5aa6") + p("M27 16c1-3 4-5 7-5-1 3-2 5-5 6", "#5c9a5c") + lf("M33 11l2-3"),
  pepper: p("M14 22c0-5 4-8 8-7 1-1 3-1 4 0 4-1 8 2 8 7 0 7-3 15-10 15S14 29 14 22z", "#4caf50") + lf("M24 15v-5c0-1 1-2 3-2", "#2f7a3a"),
  carrot: p("M13 15c3-3 7-3 9 0l15 20c1 2-1 4-3 3L13 23c-2-2-3-5 0-8z", ORANGE) + lf("M15 14l-4-6M16 13l1-8M14 15l-7-3") + t("M21 22l3-2M26 28l3-2M30 33l2-1.5"),
  daikon: p("M18 18h12l-2 19c-1 3-3 4-4 4s-3-1-4-4z", WHITE) + p("M18 18h12v4H18z", "#d6edb8") + lf("M24 18l-6-10M24 18l0-12M24 18l6-10"),
  onion: p("M24 12c2 4 13 8 13 18 0 7-6 10-13 10s-13-3-13-10c0-10 11-14 13-18z", "#e2b15f") + t("M24 16c-3 6-5 12-3 22M24 16c3 6 5 12 3 22") + lf("M24 12v-4", "#8a6a3a"),
  potato: p("M11 27c0-8 7-13 15-13 8 0 12 5 12 11 0 8-7 13-15 13-7 0-12-4-12-11z", "#d9b27a") + dot(19, 24) + dot(28, 21) + dot(30, 30) + dot(21, 32),
  sweetpotato: p("M8 30c2-8 12-16 23-16 7 0 10 3 9 6-2 8-12 16-23 16-6 0-10-2-9-6z", "#b05a7a") + t("M16 28l3-1M26 22l3-1M23 30l2-1"),
  pumpkin: p("M10 27c0-8 6-12 14-12s14 4 14 12-6 12-14 12-14-4-14-12z", "#4e7d4a") + t("M24 15c-4 5-4 19 0 24M24 15c4 5 4 19 0 24", "#9ccc7e") + p("M24 15c0-3 1-5 3-6", undefined),
  spinach: p("M24 40V24", undefined) + p("M24 26c-8 0-14-6-13-14 7 0 13 5 13 14z", DGREEN) + p("M24 24c8 0 14-6 13-14-7 0-13 5-13 14z", GREEN) + p("M24 30c-6-2-10-8-9-14", undefined) + fat("M24 36v4", "#e88a9a", 3),
  komatsuna: p("M18 40c-3-10-6-20-2-30 4 0 6 6 6 12M30 40c3-10 6-20 2-30-4 0-6 6-6 12", undefined) + p("M16 10c-5 4-5 12 2 14 5-3 5-11-2-14z", DGREEN) + p("M32 10c5 4 5 12-2 14-5-3-5-11 2-14z", GREEN) + p("M24 40V18", undefined),
  moyashi: t("M14 38c2-8 0-16 3-24M22 38c0-9 1-17 3-26M30 38c-1-8 2-15 2-22M36 38c-2-6-1-12 1-18") + dot(17, 14, 2.4, YELLOW) + dot(25, 12, 2.4, YELLOW) + dot(32, 16, 2.4, YELLOW) + dot(37, 20, 2.4, YELLOW),
  negi: fat("M12 38L32 18", WHITE, 7) + fat("M30 20l8-8", "#5fae5f", 7) + lf("M38 12l3-4M37 13l5-1"),
  broccoli: p("M20 28h8l-1 11h-6z", "#a6cf7e") + p("M13 24c-3-4 0-9 4-9 1-4 6-6 9-3 4-2 9 1 8 6 4 1 4 7 0 8-3 2-6 2-9 1-3 2-7 1-8-1-2 1-4 0-4-2z", "#4f9a5e"),
  mushroom: p("M10 24c0-8 6-13 14-13s14 5 14 13z", "#a8693f") + p("M18 24h12l-1 13c0 2-2 3-5 3s-5-1-5-3z", CREAM) + dot(18, 18, 1.8, LBEIGE) + dot(28, 16, 1.6, LBEIGE),
  ginger: p("M10 30c0-5 4-7 7-6 1-4 5-6 8-4 2-3 7-3 9 1 3 1 5 5 3 8-1 4-5 5-8 4-2 3-6 4-9 2-4 2-10 0-10-5z", "#e4c48a") + t("M18 29h3M27 26h3"),
  garlic: p("M24 10c2 5 13 9 13 19 0 7-6 10-13 10s-13-3-13-10c0-10 11-14 13-19z", "#f6f0e2") + t("M24 16c-4 5-6 13-4 23M24 16c4 5 6 13 4 23"),
  banana: p("M10 16c2 13 10 22 24 22 3 0 5-2 4-3-12-2-19-9-22-20-1-3-6-3-6 1z", YELLOW) + p("M10 16l-1-4 4 1", undefined) + t("M16 22c3 6 8 11 16 13"),
  apple: p("M24 17c-5-4-14-2-14 8 0 8 6 15 10 15 2 0 3-1 4-1s2 1 4 1c4 0 10-7 10-15 0-10-9-12-14-8z", RED) + lf("M24 17c0-4 1-6 3-8", "#7a5a3a") + p("M26 13c3-4 7-4 9-2-2 3-6 4-9 2z", "#7cbf6a"),
  mikan: c(24, 27, 13, "#f5a23c") + dot(20, 25, 0.9, "#c97a1c") + dot(28, 30, 0.9, "#c97a1c") + dot(25, 33, 0.9, "#c97a1c") + p("M24 14c2-3 6-4 8-2-2 3-6 3-8 2z", "#7cbf6a"),

  // 肉・魚
  chicken: p("M30 12c6 0 9 6 7 12-2 6-9 8-13 6l-6 6c1 2-1 4-3 3-1 2-4 1-3-1-2 0-3-3-1-4 2-1 3 0 4 1l6-6c-2-4 0-12 9-17z", TAN),
  pork: p("M8 22c0-6 6-9 16-9s16 3 16 9v4c0 6-6 10-16 10S8 32 8 26z", "#f4b3b3") + t("M12 21c6 3 18 3 24 0", WHITE) + t("M12 27c6 3 18 3 24 0", "#e98b8b"),
  beef: p("M8 24c0-7 7-11 16-11s16 4 16 11-7 12-16 12S8 31 8 24z", "#d9545a") + t("M14 22c4 2 6-2 10 0s6 4 10 0M16 29c3 1 6-2 9 0", "#f7d4d4"),
  mince: r(7, 26, 34, 11, WHITE, 3) + p("M11 27c0-7 6-11 13-11s13 4 13 11z", MEAT) + dot(17, 22, 1, "#c56565") + dot(24, 19, 1, "#c56565") + dot(29, 23, 1, "#c56565") + dot(21, 25, 1, "#c56565"),
  salmon: p("M8 26c4-8 14-12 24-10 5 1 8 4 8 8s-3 8-9 9c-10 2-19-1-23-7z", SALMON) + t("M16 21c2 4 2 9 0 12M23 18c2 5 2 11 0 15M30 17c2 5 2 11 0 16", WHITE),
  sashimi: p("M6 34c8-14 26-20 36-16-6 10-22 18-36 16z", "#7cbf6a") + p("M12 28c2-5 7-8 12-7-1 5-6 8-12 7z", "#e8604c") + p("M21 26c2-5 7-8 12-7-1 5-6 8-12 7z", SALMON) + p("M29 24c2-4 6-6 9-5-1 4-5 6-9 5z", "#f0dede"),
  sausage: p("M10 30c-2-6 3-10 9-10h10c6 0 11 4 9 10-1 3-4 4-6 4H16c-2 0-5-1-6-4z", "#c66b3d") + t("M17 25l2 3M24 25l2 3M31 25l2 3", "#f2b58a") + p("M8 27l-3-1M40 27l3-1"),
  ham: c(24, 26, 15, "#f4a7b0") + c(24, 26, 10, "#f9cdd2") + t("M20 23c2-2 6-2 8 0", "#e98b8b"),
  bacon: p("M6 18c6-4 10 4 16 0s10-4 16 0l4 2v10c-6-4-10 4-16 0s-10-4-16 0l-4-2z", "#e98b8b") + t("M7 23c6-4 10 4 16 0s10-4 16 0", WHITE),

  // 乳製品・卵・大豆
  egg: e(24, 26, 11, 14, CREAM) + t("M19 21c1-3 3-5 5-5"),
  milk: p("M15 18l4-7h10l4 7v21H15z", WHITE) + p("M15 24h18v8H15z", "#7fb2e0") + p("M15 18h18M19 11v7"),
  yogurt: p("M13 18h22l-3 20c0 1-1 2-2 2H18c-1 0-2-1-2-2z", WHITE) + r(12, 13, 24, 5, "#7fb2e0", 2) + p("M15 27h18", undefined) + c(24, 32, 3, "#f2a3b6"),
  cheese: p("M8 30l26-16 6 6v14H8z", YELLOW) + p("M8 30h32", undefined) + c(17, 34, 1.8, "#e2ad2e") + c(30, 34, 2.4, "#e2ad2e") + c(32, 23, 1.6, "#e2ad2e"),
  butter: p("M9 28l14-8 16 6-14 8z", "#ffe08a") + p("M9 28v6l16 6 14-8v-6l-14 8z", WHITE) + t("M25 34v6"),
  tofu: p("M10 20l14-6 14 6v14l-14 6-14-6z", WHITE) + p("M10 20l14 6 14-6M24 26v14"),
  natto: p("M9 22h30l-3 15H12z", WHITE) + p("M9 22l3-7h24l3 7", WHITE) + dot(17, 27, 2, BROWN) + dot(23, 29, 2, BROWN) + dot(29, 27, 2, BROWN) + dot(20, 32, 2, BROWN) + dot(27, 32, 2, BROWN),

  // 調味料
  soysauce: p("M18 18h12v21H18z", SOY) + r(21, 11, 6, 7, RED, 1.5) + p("M18 26h12v6H18z", "#f3e7d1"),
  mayo: squeeze("#fff6d6", RED) + t("M20 26h8M20 30h8", "#e8c770"),
  ketchup: squeeze(RED, WHITE) + t("M20 26h8", WHITE),
  sauce: bottle("#4a3a33", YELLOW, "#f7d28a"),
  dressing: bottle("#f6b26b", "#5a9e5a", WHITE),
  mentsuyu: bottle("#7a4a2e", "#2f6b4a", "#f3e7d1"),
  tare: bottle("#3f2a22", RED, RED),
  jam: r(14, 18, 20, 21, "#d6455c", 4) + r(13, 12, 22, 6, "#f2d36b", 2) + r(17, 25, 14, 7, WHITE, 1),
  miso: p("M10 20h28l-2 17c0 1-1 2-2 2H14c-1 0-2-1-2-2z", "#e6dccb") + e(24, 20, 14, 4, "#c98a4b") + p("M10 20c0-2 6-4 14-4s14 2 14 4", undefined),
  mirin: bottle("#f0c35a", "#a5462e", "#fff3dc"),
  vinegar: bottle("#fdf3c4", "#3c6da6", "#3c6da6"),
  sake: p("M18 20c0-4 3-5 3-8V9h6v3c0 3 3 4 3 8v18c0 1-1 2-2 2h-8c-1 0-2-1-2-2z", "#eaf2f7") + r(18, 25, 12, 8, "#3c6da6", 0),
  oil: p("M17 20c0-4 3-6 4-7V9h6v4c1 1 4 3 4 7v18c0 1-1 2-2 2H19c-1 0-2-1-2-2z", "#f7d65a") + t("M20 25h8M20 29h8", "#e2b52e"),
  sugar: r(13, 16, 22, 23, WHITE, 5) + r(11, 11, 26, 6, "#8cc7e8", 2) + r(18, 23, 5, 5, "#f6f1e6", 1) + r(25, 28, 5, 5, "#f6f1e6", 1),
  consomme: p("M12 20l12-6 12 6v12l-12 6-12-6z", "#e8c27a") + p("M12 20l12 6 12-6M24 26v12"),
  curry: r(9, 15, 30, 20, "#9a5a2c", 3) + t("M19 15v20M29 15v20M9 25h30", "#c98a4b"),
  rice: bowl(p("M10 24c0-6 6-10 14-10s14 4 14 10", WHITE) + dot(19, 19, 0.9, "#d8d1c3") + dot(26, 17, 0.9, "#d8d1c3") + dot(30, 21, 0.9, "#d8d1c3")),
  bread: p("M12 22c-3-6 3-11 12-11s15 5 12 11v15H12z", BEIGE) + p("M16 22c0-4 4-7 8-7s8 3 8 7v12H16z", LBEIGE),
  pasta: fat("M14 38L32 10", YELLOW, 2.4) + fat("M18 38L34 12", YELLOW, 2.4) + fat("M10 37L29 10", YELLOW, 2.4) + r(15, 24, 13, 5, "#3c6da6", 1.5),
  udon: bowl(p("M11 24c3-6 8-8 13-8s10 2 13 8", "#fdf6e6") + t("M14 22c4-3 8-3 12 0M20 20c4-3 8-3 12 0", "#d8cdb4") + fat("M30 10l-4 12", "#e9c27a", 2)),
  gyoza: p("M8 30c0-8 7-14 16-14s16 6 16 14z", "#f3e3c3") + p("M8 30h32", undefined) + t("M14 22l2 3M20 19l1 3M27 19l-1 3M33 22l-2 3", "#c9a77e") + p("M9 30c1 3 3 4 5 4h20c2 0 4-1 5-4", "#d99b52"),
  tuna: can("#d7e3ee", "#3c6da6", c(24, 29, 3, "#f6f1e6")),
  tomatocan: can("#d7e3ee", RED, c(24, 29.5, 4, "#f07a62") + lf("M24 25.5l-2-2M24 25.5l2-2")),
  corncan: can("#d7e3ee", "#f5c94e", e(24, 29.5, 3, 4, "#ffe38a")),
  wakame: p("M14 40c-4-8 4-12 0-20s2-12 2-12c4 4 6 8 2 14s2 10-4 18z", "#3f7a4a") + p("M26 40c-3-8 5-12 1-20s3-10 3-10c4 4 5 8 1 13s3 10-5 17z", "#4f9a5e"),
  juice: p("M15 14h18l-2 25c0 1-1 2-2 2H19c-1 0-2-1-2-2z", WHITE) + p("M16 20h16l-1.5 18H17.5z", "#f5a23c") + fat("M29 14l4-8", "#e8604c", 2.2),
  snack: p("M12 12c4 2 20 2 24 0l-2 26c-4 2-16 2-20 0z", "#f5c94e") + c(24, 25, 5, "#e8604c") + t("M14 16h20M15 35h18", "#c99a2e"),
  cookie: c(24, 25, 13, "#d9a066") + dot(19, 21, 1.8, SOY) + dot(28, 20, 1.8, SOY) + dot(26, 30, 1.8, SOY) + dot(18, 29, 1.8, SOY),

  // 日用品
  toiletpaper: p("M13 15v21c0 2.5 5 4.5 11 4.5s11-2 11-4.5V15", WHITE) + e(24, 15, 11, 4.5, "#f6f1e6") + e(24, 15, 3.5, 1.6, "#c9bfae") + t("M13 24c4 2 7 2 11 2"),
  tissue: r(8, 22, 32, 16, "#a6d4c4", 3) + e(24, 27, 8, 2.5, WHITE) + p("M18 27c0-5 2-9 6-12 2 3 2 8 6 12", WHITE),
  kitchenpaper: p("M9 18v16c0 2 2 4 4 4h22c2 0 4-2 4-4V18", WHITE) + e(24, 18, 15, 4.5, "#f6f1e6") + e(24, 18, 4, 1.5, "#c9bfae") + t("M9 26h30", "#7fb2e0"),
  dishsoap: p("M17 18h14l1 21H16z", "#8cc7e8") + p("M20 12h8v6h-8z", WHITE) + p("M28 13h5") + c(36, 20, 2, "#cfe9f7") + c(38, 14, 1.4, "#cfe9f7"),
  laundry: jug("#7fb2e0", WHITE) + r(18, 26, 12, 7, WHITE, 1),
  softener: jug("#f2a3b6", WHITE) + c(24, 30, 3.5, WHITE),
  bleach: jug(WHITE, RED) + r(18, 26, 12, 7, "#e8604c", 1),
  spray: p("M17 22h14l1 17c0 1-1 2-2 2H18c-1 0-2-1-2-2z", "#a6d4c4") + p("M19 22v-6h9l5 3v3h-4l-1-2h-4v2", WHITE) + t("M36 18l3-1M36 21l3 1"),
  sponge: r(9, 18, 30, 14, YELLOW, 4) + p("M9 26h30v4c0 1-1 2-2 2H11c-1 0-2-1-2-2z", "#6aa86a") + dot(16, 22, 1, "#d9a72e") + dot(24, 21, 1, "#d9a72e") + dot(31, 23, 1, "#d9a72e"),
  shampoo: p("M16 20c0-3 2-5 4-5h8c2 0 4 2 4 5v19H16z", PURPLE) + p("M21 9h6v6h-6zM27 10h6") + t("M20 27h8"),
  bodysoap: pump("#9fd3a8", WHITE),
  handsoap: pump("#f7c6a3", WHITE),
  soap: r(9, 22, 30, 15, "#bfe1f0", 6) + c(15, 14, 3, WHITE) + c(22, 11, 2, WHITE) + c(33, 15, 2.5, WHITE),
  toothbrush: fat("M12 38L33 17", "#f2a3b6", 5) + p("M31 13l6 6-3 3-6-6z", WHITE) + t("M31 13l-2-2M34 16l-2-2M37 19l-2-2"),
  toothpaste: p("M10 30l18-18 8 8-18 18c-2 2-6 2-8 0s-2-6 0-8z", WHITE) + p("M28 12l3-3 8 8-3 3z", "#3c6da6") + t("M15 27l6 6", "#e8604c"),
  medicine: p("M15 34a7 7 0 0 1 0-10l9-9a7 7 0 0 1 10 10l-9 9a7 7 0 0 1-10 0z", WHITE) + p("M19.5 19.5l9 9-4 4.5a7 7 0 0 1-10-10z", "#e8604c"),
  bandage: p("M12 30l18-18c2-2 6-2 7 0l1 1c2 2 1 5 0 7L20 38c-2 2-5 2-7 0l-1-1c-2-2-2-5 0-7z", "#f1cfa5") + r(19, 19, 10, 10, "#fbe9d2", 1).replace("<rect", '<rect transform="rotate(45 24 24)"') + dot(22, 24, 0.8, BROWN) + dot(26, 24, 0.8, BROWN),
  mask: p("M13 18c6-2 16-2 22 0v10c0 5-5 8-11 8s-11-3-11-8z", WHITE) + t("M14 23h20M14 28h20") + p("M13 20c-4 0-6 2-6 4s2 4 6 5M35 20c4 0 6 2 6 4s-2 4-6 5"),
  battery: p("M14 16h20v24H14z", "#7cc08f") + p("M20 12h8v4h-8z", GRAY) + p("M14 28h20") + t("M24 19v6M21 22h6"),
  garbagebag: p("M14 20c0-4 5-5 10-5s10 1 10 5l-2 18c0 2-3 3-8 3s-8-1-8-3z", DGRAY) + p("M19 15c-2-4 1-6 5-4 4-2 7 0 5 4"),
  wrap: r(7, 19, 34, 14, "#9fd3a8", 3) + t("M7 24h34") + p("M13 33l3 7h16l3-7", "#eaf2f7"),
  foil: r(7, 19, 34, 14, "#d0d4da", 3) + t("M7 24h34") + p("M13 33l3 7h16l3-7", "#f1f3f6"),
  bulb: p("M24 8c7 0 12 5 12 12 0 5-3 8-5 10v4H17v-4c-2-2-5-5-5-10 0-7 5-12 12-12z", "#ffe38a") + r(18, 34, 12, 6, GRAY, 2) + t("M21 24l3 3 3-3"),
  box: box("#e0b47c"),

  // 保存場所・タブ・切り替え
  fridge: r(13, 7, 22, 34, "#eef3f6", 4) + p("M13 20h22") + p("M17 12v4M17 24v8"),
  vegdrawer: r(8, 18, 32, 20, "#eef3f6", 3) + p("M8 25h32") + p("M20 31h8") + p("M18 18c0-6 3-10 6-12 3 2 6 6 6 12", GREEN),
  freezer: r(10, 9, 28, 30, "#dcebf7", 4) + t("M24 15v18M16 19l16 10M32 19L16 29", DBLUE),
  roomshelf: p("M10 22h28l-3 16H13z", "#e3b979") + p("M16 22l5-9M32 22l-5-9M10 22h28M17 28v6M24 28v6M31 28v6"),
  tab_add: c(24, 24, 14, "#7cc08f") + p("M24 17v14M17 24h14"),
  tab_stock: p("M10 22h28l-3 16H13z", "#e3b979") + p("M16 22l5-9M32 22l-5-9M10 22h28M17 28v6M24 28v6M31 28v6"),
  tab_shop: p("M7 11h5l4 19h18l3-13H15") + p("M15 17h22l-3 13H18z", "#8cc7e8") + c(20, 36, 2.5, WHITE) + c(32, 36, 2.5, WHITE),
  tab_recipe: p("M10 24h24v4a8 8 0 0 1-8 8h-8a8 8 0 0 1-8-8z", RED) + p("M34 26h6M16 19c0-3 3-3 3-6M23 19c0-3 3-3 3-6"),
  mode_food: c(24, 27, 14, RED) + lf("M24 15l-4-4M24 15l5-3M24 15l-7 1M24 15l7 2M24 15v-5"),
  mode_daily: p("M13 15v21c0 2.5 5 4.5 11 4.5s11-2 11-4.5V15", WHITE) + e(24, 15, 11, 4.5, "#f6f1e6") + e(24, 15, 3.5, 1.6, "#c9bfae"),
  can: can("#d7e3ee", RED, c(24, 29.5, 4, "#f07a62") + lf("M24 25.5l-2-2M24 25.5l2-2")),
  snow: c(24, 24, 15, "#dcebf7") + t("M24 13v22M14.5 18.5l19 11M33.5 18.5l-19 11", DBLUE),

  // 料理
  dish_don: bowl(p("M10 24c1-5 7-9 14-9s13 4 14 9", "#f5c94e") + c(20, 19, 2.5, "#e8a33c") + p("M26 17c2 0 4 1 5 3", "#7cbf6a")),
  dish_nimono: pot(p("M13 21c0-4 5-6 11-6s11 2 11 6", "#d9b27a") + c(19, 18, 2, ORANGE)),
  dish_curry: plate(p("M12 30c0-3 5-5 12-5s12 2 12 5c0 2-5 4-12 4s-12-2-12-4z", "#c98a2e") + e(16, 29, 4, 2, WHITE) + dot(26, 28, 1.6, ORANGE) + dot(30, 30, 1.6, "#e6c35a")),
  dish_itame: pan(p("M9 26c2-6 8-8 14-8s12 2 13 8", "#9ccc7e") + c(17, 22, 2, ORANGE) + c(27, 21, 2, "#f4b3b3")),
  dish_tamagoyaki: plate(r(13, 22, 22, 9, YELLOW, 4) + t("M20 22v9M27 22v9", "#d9a72e")),
  dish_omurice: plate(p("M10 29c0-6 6-10 14-10s14 4 14 10z", YELLOW) + p("M14 24c4-2 6 1 10-1s6-1 10 1", undefined).replace(K, "#e8604c").replace('stroke-width="2.2"', 'stroke-width="2.6"')),
  dish_soup: bowl(p("M10 24c3-3 8-4 14-4s11 1 14 4", "#c98a4b") + p("M18 14c0-3 3-3 3-6M27 14c0-3 3-3 3-6")),
  dish_hiyayakko: plate(p("M14 22l10-4 10 4v6l-10 4-10-4z", WHITE) + p("M14 22l10 4 10-4M24 26v6") + dot(22, 21, 1.2, "#5fae5f") + dot(26, 20, 1.2, "#5fae5f")),
  dish_ohitashi: bowl(p("M12 24c2-4 6-6 12-6s10 2 12 6", DGREEN) + t("M16 21l4 2M24 19l2 3M30 21l-2 2", "#2f7a3a")),
  dish_pasta: plate(p("M12 29c0-5 5-8 12-8s12 3 12 8", "#f0c35a") + t("M15 27c3-3 6 1 9-2s6 1 9-1M16 30c4-2 7 0 10-1", "#d9a72e") + c(28, 24, 2, RED)),
  dish_toast: plate(p("M14 30c-2-4 1-9 10-9s12 5 10 9z", BEIGE) + p("M18 28c0-2 2-4 6-4s6 2 6 4z", YELLOW)),
  dish_salad: bowl(p("M10 24c0-5 6-9 14-9s14 4 14 9", "#b9df8f") + c(18, 18, 2.5, RED) + c(29, 19, 2, YELLOW) + t("M23 16l2 4", "#4f9a5e")),
  dish_fish: plate(p("M10 28c4-6 12-8 20-5l6-4v12l-6-4c-8 3-16 1-20-4z", SALMON) + dot(15, 26)),
  dish_onigiri: p("M24 9c5 0 15 18 15 25 0 4-4 6-15 6S9 38 9 34c0-7 10-25 15-25z", WHITE) + p("M15 30h18v10c-3 .5-6 .6-9 .6s-6-.1-9-.6z", "#2f3d35") + dot(24, 23, 2.4, "#f5c94e"),
  dish_nabe: pot(p("M12 21c0-4 5-6 12-6s12 2 12 6", "#f4f7e8") + p("M16 19c2-2 5-2 7 0", undefined) + c(29, 18, 2, "#f4b3b3")),
  // 置き場所(部屋)
  room_kitchen: r(6, 24, 36, 15, "#e9e2d3", 3) + p("M13 24c0 5 5 8 11 8s11-3 11-8", "#cfe3ee") + p("M24 24V13c0-2 1-3 3-3h3c2 0 3 1 3 3v2", undefined) + dot(33, 19, 1.6, "#8cc7e8"),
  room_wash: e(24, 14, 9, 9, "#dcebf7") + t("M20 11l3-3M22 15l5-5", WHITE) + r(9, 26, 30, 6, WHITE, 3) + p("M13 32h22l-3 9H16z", "#a6d4c4"),
  room_bath: c(15, 15, 3, WHITE) + c(22, 11, 2.2, WHITE) + c(29, 16, 3.5, WHITE) + p("M6 24h36v5c0 6-4 9-10 9H16c-6 0-10-3-10-9z", "#8cc7e8") + p("M5 24h38") + p("M13 38l-2 3M35 38l2 3"),
  room_toilet: r(12, 7, 16, 11, WHITE, 3) + p("M8 20h26c0 8-5 12-11 12l1 7H13l1-8c-4-2-6-6-6-11z", WHITE) + e(21, 20, 13, 3, "#cfe3ee"),
  room_closet: r(9, 7, 30, 34, "#e3b979", 4) + p("M24 7v34") + c(21, 25, 1.4, K) + c(27, 25, 1.4, K) + p("M9 36h30", undefined),
  room_door: p("M6 41h36") + r(13, 7, 22, 34, "#c98a5a", 3) + r(17, 11, 14, 11, "#e3b979", 2) + c(30, 28, 1.8, YELLOW),
  room_sofa: p("M10 23c0-4 2-6 6-6h16c4 0 6 2 6 6v3H10z", "#9fd3a8") + r(5, 24, 38, 11, "#7cc08f", 5) + p("M10 35v4M38 35v4") + t("M24 26v8"),
  room_bed: r(6, 13, 7, 26, "#c98a5a", 2) + r(10, 23, 33, 10, WHITE, 3) + p("M22 23h21v10H22z", "#f2a3b6") + e(17, 20, 5, 3, WHITE) + p("M10 33v6M42 33v6"),
  room_shelf: r(9, 7, 30, 34, "#e3b979", 3) + p("M9 18h30M9 29h30") + r(13, 11, 5, 7, "#8cc7e8", 1) + r(20, 12, 5, 6, "#f2a3b6", 1) + r(28, 22, 7, 7, "#f5c94e", 1) + r(14, 33, 9, 8, "#9fd3a8", 1),
  room_drawer: r(9, 8, 30, 32, "#e3b979", 4) + p("M9 19h30M9 30h30") + p("M21 13.5h6M21 24.5h6M21 35h6"),
  room_shed: p("M7 22L24 9l17 13", undefined) + p("M10 20v20h28V20L24 10z", "#c9c2b4") + r(19, 27, 10, 13, "#8c8a86", 1),
  room_plant: p("M24 28c0-8-4-14-10-15 0 7 4 12 10 15zM24 28c0-8 4-14 10-15 0 7-4 12-10 15z", "#7cc08f") + p("M24 28v-4") + p("M15 28h18l-3 12H18z", "#e3a66b"),
  room_car: p("M8 30v-5l5-9h20l6 9v5c0 2-1 3-3 3H11c-2 0-3-1-3-3z", "#f07a62") + p("M15 18h18l4 7H11z", "#dcebf7") + c(15, 33, 4, "#5b5a57") + c(33, 33, 4, "#5b5a57"),
  room_desk: r(7, 22, 34, 5, "#c98a5a", 2) + p("M10 27v13M38 27v13") + r(14, 9, 18, 12, "#dcebf7", 2) + p("M23 21v1"),
  // 画面の小さな記号
  folder: p("M6 14c0-2 1-3 3-3h10l4 4h16c2 0 3 1 3 3v19c0 2-1 3-3 3H9c-2 0-3-1-3-3z", "#f5c94e") + p("M6 20h36", undefined),
  folder_open: p("M6 14c0-2 1-3 3-3h10l4 4h14c2 0 3 1 3 3v3", "#f5c94e") + p("M9 21h33l-4 16c0 2-1 3-3 3H8c-2 0-3-1-2-3z", "#f8d97a"),
  pin: p("M24 41c-6-8-12-14-12-21a12 12 0 0 1 24 0c0 7-6 13-12 21z", RED) + c(24, 20, 4, WHITE),
  pencil: p("M10 38l3-9 19-19 6 6-19 19z", YELLOW) + p("M29 13l6 6") + p("M10 38l3-9 6 6z", LBEIGE),
  broom: fat("M34 8L22 26", BROWN, 3) + p("M18 22l8 6-4 12c-6-1-11-5-13-10z", "#f0c35a") + t("M15 30l7 3M17 26l7 4"),
  home: p("M8 24L24 10l16 14", undefined) + p("M12 21v17h24V21L24 11z", "#f3dfc4") + r(20, 27, 8, 11, "#e8604c", 1.5),
  search: c(21, 21, 11, "#dcebf7") + fat("M29 29l9 9", BROWN, 3),
  tag: p("M8 10h16l16 16-14 14L8 24z", "#f5c94e") + c(16, 18, 3, WHITE),
  camera: r(7, 15, 34, 23, "#9aa8b6", 4) + p("M17 15l3-5h8l3 5") + c(24, 26, 7, "#dcebf7") + dot(35, 20, 1.5),
  gear: p("M21 7h6l1 5 4 2 5-2 3 5-4 4v4l4 4-3 5-5-2-4 2-1 5h-6l-1-5-4-2-5 2-3-5 4-4v-4l-4-4 3-5 5 2 4-2z", "#c9c2b4") + c(24, 24, 5, WHITE),
  clock: c(24, 25, 14, "#fff3dc") + p("M24 17v8l6 4") + p("M14 9l-5 4M34 9l5 4"),
  sparkle: p("M24 8c1 9 4 13 13 14-9 1-12 5-13 14-1-9-4-13-13-14 9-1 12-5 13-14z", YELLOW) + p("M37 32c.5 3 2 4.5 5 5-3 .5-4.5 2-5 5-.5-3-2-4.5-5-5 3-.5 4.5-2 5-5z", YELLOW),
  drop: p("M24 8c6 9 12 15 12 22a12 12 0 0 1-24 0c0-7 6-13 12-22z", "#8cc7e8") + t("M18 30c0 3 2 5 4 6", WHITE),
  keyboard: r(6, 14, 36, 22, "#eef3f6", 4) + t("M12 21h2M18 21h2M24 21h2M30 21h2M36 21h0M12 27h2M18 27h2M24 27h2M30 27h2M16 32h16"),
  check: c(24, 24, 15, "#7cc08f") + p("M16 24l6 6 11-12"),
  warn: p("M24 8l17 30H7z", YELLOW) + p("M24 19v9") + dot(24, 33, 1.6),
  party: p("M10 40l8-22 12 12z", "#f5c94e") + t("M14 30l5 5M16 24l8 8") + dot(30, 12, 1.8, RED) + dot(38, 18, 1.8, DBLUE) + dot(36, 9, 1.8, "#7cc08f") + t("M27 20c2-4 6-5 9-3M30 25c3-1 6 0 8 2"),
};

export type IconId = keyof typeof ICONS;

/** SVG の文字列(トーストなど HTML に入れる用) */
export const iconSvg = (id: string, size = 24, line?: string) =>
  ICONS[id]
    ? `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 48 48" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${line ? ICONS[id].split(K).join(line) : ICONS[id]}</svg>`
    : "";

/* ---------- 何にどのアイコンを使うか ---------- */
/** 食品データの最初の名前 → アイコン */
export const FOOD_ICON: Record<string, string> = {
  "キャベツ": "cabbage", "レタス": "lettuce", "白菜": "hakusai", "トマト": "tomato", "きゅうり": "cucumber", "なす": "eggplant",
  "ピーマン": "pepper", "にんじん": "carrot", "大根": "daikon", "玉ねぎ": "onion", "じゃがいも": "potato", "さつまいも": "sweetpotato",
  "かぼちゃ": "pumpkin", "ほうれん草": "spinach", "小松菜": "komatsuna", "もやし": "moyashi", "ねぎ": "negi", "ブロッコリー": "broccoli",
  "きのこ": "mushroom", "生姜": "ginger", "にんにく": "garlic", "バナナ": "banana", "りんご": "apple", "みかん": "mikan",
  "鶏肉": "chicken", "豚肉": "pork", "牛肉": "beef", "ひき肉": "mince", "鮭": "salmon", "刺身": "sashimi",
  "ソーセージ": "sausage", "ハム": "ham", "ベーコン": "bacon",
  "牛乳": "milk", "ヨーグルト": "yogurt", "卵": "egg", "チーズ": "cheese", "バター": "butter", "豆腐": "tofu", "納豆": "natto",
  "醤油": "soysauce", "マヨネーズ": "mayo", "ケチャップ": "ketchup", "ソース": "sauce", "ドレッシング": "dressing", "めんつゆ": "mentsuyu",
  "焼肉のたれ": "tare", "ジャム": "jam", "味噌": "miso", "みりん": "mirin", "酢": "vinegar", "料理酒": "sake", "ごま油": "oil",
  "砂糖": "sugar", "コンソメ": "consomme", "カレールー": "curry",
  "米": "rice", "食パン": "bread", "パスタ": "pasta", "冷凍うどん": "udon", "うどん": "udon", "冷凍餃子": "gyoza",
  "ツナ缶": "tuna", "トマト缶": "tomatocan", "コーン缶": "corncan", "わかめ": "wakame", "ジュース": "juice", "お菓子": "snack",
};
/** 日用品:名前に含まれる言葉 → アイコン(上から順に探す) */
export const DAILY_ICON_WORDS: [string, string[]][] = [
  ["toiletpaper", ["トイレットペーパー", "トイレットロール"]], ["kitchenpaper", ["キッチンペーパー", "ペーパータオル"]], ["tissue", ["ティッシュ"]],
  ["dishsoap", ["食器用", "台所用", "ジョイ", "キュキュット"]], ["bleach", ["漂白", "ハイター"]], ["softener", ["柔軟剤"]],
  ["laundry", ["洗濯", "洗剤"]], ["spray", ["スプレー", "クリーナー", "消臭", "除菌", "マジックリン", "カビ"]], ["sponge", ["スポンジ", "たわし"]],
  ["shampoo", ["シャンプー", "リンス", "コンディショナー", "トリートメント"]], ["bodysoap", ["ボディソープ"]], ["handsoap", ["ハンドソープ"]],
  ["soap", ["石けん", "石鹸", "洗顔"]], ["toothpaste", ["歯みがき粉", "歯磨き粉", "歯みがき", "歯磨き"]], ["toothbrush", ["歯ブラシ"]],
  ["bandage", ["絆創膏", "ばんそうこう"]], ["mask", ["マスク"]], ["medicine", ["薬", "サプリ", "目薬", "湿布"]],
  ["battery", ["電池"]], ["garbagebag", ["ゴミ袋", "ごみ袋", "ポリ袋"]], ["wrap", ["ラップ", "保存袋", "ジップ"]], ["foil", ["アルミ"]], ["bulb", ["電球"]],
];
/** 分類 → アイコン */
export const CAT_ICON: Record<string, string> = {
  veg: "carrot", meat: "beef", dairy: "milk", season: "soysauce", staple: "rice", frozen: "snow", processed: "tomatocan", snack: "cookie", drink: "juice", other: "box",
  d_clean: "spray", d_paper: "toiletpaper", d_bath: "shampoo", d_med: "medicine", d_kitchen: "wrap", d_supply: "battery", d_other: "box",
};
/** 保存場所 → アイコン */
export const STORE_ICON: Record<string, string> = { fridge: "fridge", vege: "vegdrawer", freezer: "freezer", room: "roomshelf" };
/** 定番レシピ → 料理のアイコン */
export const RECIPE_ICON: Record<string, string> = {
  "親子丼": "dish_don", "肉じゃが": "dish_nimono", "カレー": "dish_curry", "野菜炒め": "dish_itame", "回鍋肉": "dish_itame",
  "卵焼き": "dish_tamagoyaki", "オムライス": "dish_omurice", "味噌汁": "dish_soup", "豚汁": "dish_soup", "麻婆豆腐": "dish_itame",
  "冷奴": "dish_hiyayakko", "ほうれん草のおひたし": "dish_ohitashi", "ナポリタン": "dish_pasta", "きのこの和風パスタ": "dish_pasta",
  "フレンチトースト": "dish_toast", "ポテトサラダ": "dish_salad", "トマトと卵の炒め物": "dish_itame", "もやしナムル": "dish_salad",
  "鮭のホイル焼き": "dish_fish", "焼きうどん": "dish_itame", "ツナマヨおにぎり": "dish_onigiri", "白菜と豚肉のミルフィーユ鍋": "dish_nabe",
  "コールスロー": "dish_salad", "かぼちゃの煮物": "dish_nimono",
};
export const dailyIcon = (name: string) => DAILY_ICON_WORDS.find(([, ws]) => ws.some((w) => name.includes(w)))?.[0];

/** 文中の記号(絵文字)→ アイコン */
export const EMOJI_ICON: Record<string, string> = {
  "🛒": "tab_shop", "📍": "pin", "❄️": "snow", "🍳": "tab_recipe", "✏️": "pencil", "🧹": "broom", "🧊": "freezer", "🏠": "home",
  "🔍": "search", "🥤": "juice", "💡": "bulb", "🏷️": "tag", "📷": "camera", "⚙️": "gear", "⏰": "clock", "✨": "sparkle", "💧": "drop", "📭": "box",
  "🎉": "party", "✅": "check", "⌨️": "keyboard", "📦": "box", "⚠️": "warn", "🧺": "roomshelf", "🧻": "toiletpaper",
};
const EMOJI_RE = new RegExp(Object.keys(EMOJI_ICON).map((k) => k.replace(/\uFE0F/g, "")).sort((a, b) => b.length - a.length).map((k) => k + "\uFE0F?").join("|"), "gu");
/** HTML の中の絵文字をアイコンに置きかえる */
export const withIcons = (html: string, size = 18) =>
  html.replace(EMOJI_RE, (m) => iconSvg(EMOJI_ICON[m] ?? EMOJI_ICON[m + "\uFE0F"] ?? EMOJI_ICON[m.replace(/\uFE0F/g, "")], size) || m);

/* ---------- 置き場所のアイコン(名前から自動) ---------- */
const PLACE_WORDS: [string, string[]][] = [
  ["room_kitchen", ["キッチン", "台所", "シンク", "流し"]], ["room_wash", ["洗面", "脱衣"]], ["room_bath", ["風呂", "浴室", "バス"]],
  ["room_toilet", ["トイレ", "お手洗い"]], ["room_door", ["玄関", "下駄箱", "靴箱"]], ["room_closet", ["押し入れ", "押入", "クローゼット", "収納", "納戸"]],
  ["room_sofa", ["リビング", "居間"]], ["room_bed", ["寝室", "ベッド"]], ["room_drawer", ["引き出し", "引出", "チェスト", "タンス", "箪笥"]],
  ["room_shelf", ["棚", "ラック", "パントリー"]], ["room_shed", ["物置", "倉庫", "ガレージ"]], ["room_plant", ["ベランダ", "庭", "バルコニー"]],
  ["room_car", ["車"]], ["fridge", ["冷蔵庫"]], ["room_desk", ["書斎", "机", "デスク", "仕事部屋"]],
];
const PLACE_COLORS = ["#f7b2a6", "#f5c94e", "#9fd3a8", "#8cc7e8", "#c7b3e6", "#f2a3b6", "#f6b26b", "#a6d4c4"];
/** 名前から色を選ぶ(同じ名前ならいつも同じ色) */
export const placeColor = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.codePointAt(0)!) >>> 0;
  return PLACE_COLORS[h % PLACE_COLORS.length];
};
const escX = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
/** 名前に合う部屋の絵。なければ、名前の色と頭文字のフォルダーを作る */
export function placeIcon(name: string, size = 40) {
  const id = PLACE_WORDS.find(([, ws]) => ws.some((w) => name.includes(w)))?.[0];
  if (id) return iconSvg(id, size);
  const col = placeColor(name);
  const n = parseInt(col.slice(1), 16), mix = (v: number) => Math.round(v + (255 - v) * 0.6);
  const light = `rgb(${mix(n >> 16)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
  const ch = escX([...name.trim()][0] ?? "?");
  const body = p("M6 15c0-3 2-5 5-5h8c2 0 3 1 4 2l2 2h12c3 0 5 2 5 5v17c0 3-2 5-5 5H11c-3 0-5-2-5-5z", col)
    + p("M6 20c0-2 2-3 4-3h28c2 0 4 1 4 3v14c0 3-2 5-5 5H11c-3 0-5-2-5-5z", light)
    + `<text x="24" y="34.5" text-anchor="middle" font-size="15" font-weight="800" fill="${K}" font-family="'Hiragino Maru Gothic ProN','Hiragino Sans','Noto Sans JP',sans-serif">${ch}</text>`
    + `<circle cx="12.5" cy="31" r="2.2" fill="#f2a3b6"/><circle cx="35.5" cy="31" r="2.2" fill="#f2a3b6"/>`;
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 48 48" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

/** くるくる回す絵の候補(トマト缶+食品+日用品) */
export const SPIN_POOL = ["can", "can", ...new Set(Object.values(FOOD_ICON)), ...DAILY_ICON_WORDS.map(([id]) => id)];
