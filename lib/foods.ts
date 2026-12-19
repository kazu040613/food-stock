// 食品の知識データ(保存方法・開封後・目安日数)
// st: 未開封の保存場所 / ost: 開封後の保存場所 / od: 開封後の目安日数
// 開封後の日数・保存方法は 2026-12 にメーカー/農水省などの公式情報で確認済み
// (根拠一覧: プロジェクト資料「保存方法の確認表」)。公式に幅がある物は短い方に合わせている。
// type: 既定の管理方法 / fd: 購入日管理の使い切り目安 / e: 絵文字
import type { Store, ItemType } from "./types";

export type Food = {
  k: string[]; e: string; cat: string; st: Store; type: ItemType;
  fd?: number; ost?: Store; od?: number; unit: string; tip: string;
};
export type Recipe = { n: string; e: string; need: string[]; opt: string[] };

export const FOODS: Food[] = [
  {k:["キャベツ"],e:"🥬",cat:"veg",st:"vege",type:"bought",fd:10,unit:"玉",tip:"カットしたら切り口をラップで。芯をくり抜くと長持ち。"},
  {k:["レタス"],e:"🥬",cat:"veg",st:"vege",type:"bought",fd:5,unit:"玉",tip:"傷みやすい。湿らせたキッチンペーパーで包むと◎"},
  {k:["白菜"],e:"🥬",cat:"veg",st:"vege",type:"bought",fd:10,unit:"株",tip:"丸ごとなら新聞紙で包んで立てて保存。"},
  {k:["トマト","ミニトマト"],e:"🍅",cat:"veg",st:"vege",type:"bought",fd:5,unit:"個",tip:"完熟なら野菜室、青いうちは常温で追熟。"},
  {k:["きゅうり"],e:"🥒",cat:"veg",st:"vege",type:"bought",fd:5,unit:"本",tip:"低温に弱いので冷やしすぎに注意。"},
  {k:["なす"],e:"🍆",cat:"veg",st:"vege",type:"bought",fd:5,unit:"本",tip:"低温に弱い。1本ずつラップで包むと◎"},
  {k:["ピーマン","パプリカ"],e:"🫑",cat:"veg",st:"vege",type:"bought",fd:7,unit:"個",tip:"水気を拭いてポリ袋に入れて保存。"},
  {k:["にんじん","人参"],e:"🥕",cat:"veg",st:"vege",type:"bought",fd:14,unit:"本",tip:"水気が大敵。キッチンペーパーで包む。"},
  {k:["大根"],e:"🥕",cat:"veg",st:"vege",type:"bought",fd:7,unit:"本",tip:"葉は切り落として別に保存すると長持ち。"},
  {k:["玉ねぎ","たまねぎ","玉葱"],e:"🧅",cat:"veg",st:"room",type:"bought",fd:30,unit:"個",tip:"風通しのよい冷暗所で。カット後は冷蔵。"},
  {k:["じゃがいも","ジャガイモ"],e:"🥔",cat:"veg",st:"room",type:"bought",fd:30,unit:"個",tip:"光の当たらない涼しい所で(冷蔵不要)。芽や緑色の部分は必ず取り除く。"},
  {k:["さつまいも"],e:"🍠",cat:"veg",st:"room",type:"bought",fd:30,unit:"本",tip:"寒さに弱いので冷蔵庫に入れない。"},
  {k:["かぼちゃ"],e:"🎃",cat:"veg",st:"room",type:"bought",fd:30,unit:"個",tip:"丸ごとは常温。カット後は種とワタを取って冷蔵、数日で。"},
  {k:["ほうれん草","ほうれんそう"],e:"🥬",cat:"veg",st:"vege",type:"bought",fd:3,unit:"束",tip:"傷みが早い。すぐ使わないなら茹でて冷凍。"},
  {k:["小松菜"],e:"🥬",cat:"veg",st:"vege",type:"bought",fd:3,unit:"束",tip:"立てて保存すると長持ち。"},
  {k:["もやし"],e:"🌱",cat:"veg",st:"fridge",type:"bought",fd:2,unit:"袋",tip:"とても傷みやすい。買ったらすぐ使おう。"},
  {k:["ねぎ","長ねぎ","青ねぎ","ネギ"],e:"🌿",cat:"veg",st:"vege",type:"bought",fd:7,unit:"本",tip:"刻んで冷凍しておくと便利。"},
  {k:["ブロッコリー"],e:"🥦",cat:"veg",st:"vege",type:"bought",fd:4,unit:"株",tip:"黄色くなる前に。茹でて冷凍も可。"},
  {k:["きのこ","しめじ","えのき","まいたけ","しいたけ","エリンギ"],e:"🍄",cat:"veg",st:"fridge",type:"bought",fd:5,unit:"パック",tip:"洗わずに保存。ほぐして冷凍もOK。"},
  {k:["生姜","しょうが"],e:"🫚",cat:"veg",st:"fridge",type:"bought",fd:14,unit:"個",tip:"乾燥しないようラップで包む。"},
  {k:["にんにく"],e:"🧄",cat:"veg",st:"room",type:"bought",fd:30,unit:"個",tip:"風通しのよい場所で。"},
  {k:["バナナ"],e:"🍌",cat:"veg",st:"room",type:"bought",fd:4,unit:"本",tip:"吊るすと傷みにくい。"},
  {k:["りんご"],e:"🍎",cat:"veg",st:"vege",type:"bought",fd:14,unit:"個",tip:"エチレンを出すのでポリ袋に入れて。"},
  {k:["みかん"],e:"🍊",cat:"veg",st:"room",type:"bought",fd:10,unit:"個",tip:"風通しのよい冷暗所で。"},
  {k:["鶏肉","鶏むね","鶏もも","ささみ","手羽"],e:"🍗",cat:"meat",st:"fridge",type:"shohi",unit:"パック",tip:"すぐ使わない分は早めに冷凍。"},
  {k:["豚肉","豚バラ","豚こま","豚ロース"],e:"🥩",cat:"meat",st:"fridge",type:"shohi",unit:"パック",tip:"すぐ使わない分は早めに冷凍。"},
  {k:["牛肉","牛こま"],e:"🥩",cat:"meat",st:"fridge",type:"shohi",unit:"パック",tip:"すぐ使わない分は早めに冷凍。"},
  {k:["ひき肉","挽肉","ミンチ"],e:"🥩",cat:"meat",st:"fridge",type:"shohi",unit:"パック",tip:"特に傷みやすい。当日〜翌日に使うか冷凍。"},
  {k:["鮭","サーモン","さば","魚"],e:"🐟",cat:"meat",st:"fridge",type:"shohi",unit:"切れ",tip:"水気を拭いてラップ。早めに使うか冷凍。"},
  {k:["刺身"],e:"🍣",cat:"meat",st:"fridge",type:"shohi",unit:"パック",tip:"買った日のうちに。"},
  {k:["ソーセージ","ウインナー"],e:"🌭",cat:"meat",st:"fridge",type:"shomi",ost:"fridge",od:3,unit:"袋",tip:"開封後は期限に関わらず早めに。"},
  {k:["ハム"],e:"🥓",cat:"meat",st:"fridge",type:"shomi",ost:"fridge",od:3,unit:"パック",tip:"開封後は期限に関わらず早めに。"},
  {k:["ベーコン"],e:"🥓",cat:"meat",st:"fridge",type:"shomi",ost:"fridge",od:5,unit:"パック",tip:"使い切れない分は小分けして冷凍。"},
  {k:["牛乳","ミルク"],e:"🥛",cat:"dairy",st:"fridge",type:"shomi",ost:"fridge",od:2,unit:"本",tip:"開封後は期限に関わらず2日を目安に飲みきる。"},
  {k:["ヨーグルト"],e:"🥣",cat:"dairy",st:"fridge",type:"shomi",ost:"fridge",od:2,unit:"個",tip:"開封後は2日を目安に。冷凍は分離するので向かない。"},
  {k:["卵","たまご"],e:"🥚",cat:"dairy",st:"fridge",type:"shomi",unit:"個",tip:"賞味期限は「生で食べられる」期限。過ぎたら加熱調理で早めに。"},
  {k:["チーズ"],e:"🧀",cat:"dairy",st:"fridge",type:"shomi",ost:"fridge",od:7,unit:"個",tip:"開封後は空気に触れないよう包む。"},
  {k:["バター"],e:"🧈",cat:"dairy",st:"fridge",type:"shomi",ost:"fridge",od:14,unit:"個",tip:"開封後はラップで包んで2週間が目安。使い切りサイズに分けて冷凍も可。"},
  {k:["豆腐"],e:"⬜",cat:"processed",st:"fridge",type:"shohi",ost:"fridge",od:1,unit:"丁",tip:"開封後は水道水に浸けて冷蔵、水は毎日交換して翌日までに。"},
  {k:["納豆"],e:"🫘",cat:"processed",st:"fridge",type:"shomi",unit:"パック",tip:"冷凍保存もできる。"},
  {k:["醤油","しょうゆ"],e:"🍶",cat:"season",st:"room",type:"shomi",ost:"fridge",od:60,unit:"本",tip:"開封後は冷蔵。密封ボトル(二重構造)の商品は常温OK、日数は商品の表示を確認。"},
  {k:["マヨネーズ"],e:"🧴",cat:"season",st:"room",type:"shomi",ost:"fridge",od:30,unit:"本",tip:"冷凍や冷やしすぎは分離の原因。"},
  {k:["ケチャップ"],e:"🍅",cat:"season",st:"room",type:"shomi",ost:"fridge",od:30,unit:"本",tip:"逆さまに立てると最後まで使いやすい。"},
  {k:["ソース"],e:"🧴",cat:"season",st:"room",type:"shomi",ost:"fridge",od:30,unit:"本",tip:"開封後は冷蔵。中濃・とんかつは約1ヶ月、ウスターは約2ヶ月が目安。"},
  {k:["ドレッシング"],e:"🥗",cat:"season",st:"room",type:"shomi",ost:"fridge",od:30,unit:"本",tip:"生タイプは未開封でも冷蔵。"},
  {k:["めんつゆ"],e:"🍶",cat:"season",st:"room",type:"shomi",ost:"fridge",od:14,unit:"本",tip:"開封後は必ず冷蔵。ストレートタイプは3日以内。"},
  {k:["焼肉のたれ","たれ"],e:"🧴",cat:"season",st:"room",type:"shomi",ost:"fridge",od:14,unit:"本",tip:"開封後は必ず冷蔵、2週間が目安。"},
  {k:["ジャム"],e:"🍓",cat:"season",st:"room",type:"shomi",ost:"fridge",od:14,unit:"瓶",tip:"清潔なスプーンで取る。"},
  {k:["鍋つゆ","鍋の素","鍋スープ"],e:"🍲",cat:"season",st:"room",type:"shomi",ost:"fridge",od:3,unit:"袋",tip:"開ける前は常温。開けたら冷蔵して早めに(ストレートは2〜3日)。濃縮タイプは表示を確認。"},
  {k:["味噌","みそ"],e:"🥣",cat:"season",st:"fridge",type:"shomi",ost:"fridge",od:90,unit:"個",tip:"冷蔵で。冷凍しても固まらず使える。"},
  {k:["みりん"],e:"🍶",cat:"season",st:"room",type:"shomi",ost:"room",od:30,unit:"本",tip:"本みりんはキャップを閉めて冷暗所で(冷蔵して白く結晶化しても品質は問題なし)。みりん風調味料は開封後冷蔵。"},
  {k:["酢"],e:"🍶",cat:"season",st:"room",type:"shomi",ost:"room",od:180,unit:"本",tip:"穀物酢・米酢は常温でOK。黒酢・りんご酢は3ヶ月目安、カンタン酢など調味酢は開封後冷蔵。"},
  {k:["料理酒","酒"],e:"🍶",cat:"season",st:"room",type:"shomi",ost:"room",od:30,unit:"本",tip:"キャップを閉めて冷暗所で。"},
  {k:["ごま油","サラダ油","オリーブオイル","油"],e:"🫒",cat:"season",st:"room",type:"shomi",ost:"room",od:30,unit:"本",tip:"開封後は光と熱を避けて常温で、1〜2ヶ月で使い切る。冷蔵は不要。"},
  {k:["砂糖","塩"],e:"🧂",cat:"season",st:"room",type:"shomi",unit:"袋",tip:"湿気を避けて密閉。基本的に長持ち。"},
  {k:["コンソメ","鶏ガラ","だし"],e:"🧂",cat:"season",st:"room",type:"shomi",unit:"個",tip:"湿気を避けて保存。"},
  {k:["カレールー","カレー"],e:"🍛",cat:"season",st:"room",type:"shomi",ost:"fridge",od:90,unit:"箱",tip:"開封後は密閉容器に入れて冷蔵、3ヶ月が目安。"},
  {k:["米","お米","白米","無洗米"],e:"🍚",cat:"staple",st:"room",type:"shomi",unit:"kg",tip:"密閉容器に入れて野菜室が理想。精米から1ヶ月が目安。"},
  {k:["食パン","パン"],e:"🍞",cat:"staple",st:"room",type:"shomi",unit:"斤",tip:"食べきれない分は1枚ずつ冷凍。冷蔵は劣化が早いので避ける。"},
  {k:["パスタ","スパゲッティ"],e:"🍝",cat:"staple",st:"room",type:"shomi",unit:"袋",tip:"開封後は密閉して湿気を避ける。"},
  {k:["冷凍うどん"],e:"🍜",cat:"frozen",st:"freezer",type:"shomi",unit:"玉",tip:"凍ったまま茹でられる。家庭の冷凍庫では未開封でも2〜3ヶ月で食べるのがおすすめ。"},
  {k:["うどん","そば","ラーメン"],e:"🍜",cat:"staple",st:"room",type:"shomi",unit:"袋",tip:"生麺は冷蔵で。"},
  {k:["冷凍餃子","餃子","冷凍"],e:"🥟",cat:"frozen",st:"freezer",type:"shomi",unit:"袋",tip:"開封後は空気を抜いて口を閉じる。家庭の冷凍庫では未開封でも2〜3ヶ月で食べるのがおすすめ。"},
  {k:["ツナ缶","ツナ"],e:"🥫",cat:"processed",st:"room",type:"shomi",ost:"fridge",od:2,unit:"缶",tip:"開封後は別容器に移して冷蔵、早めに。"},
  {k:["トマト缶"],e:"🥫",cat:"processed",st:"room",type:"shomi",ost:"fridge",od:2,unit:"缶",tip:"開封後は別容器に移して冷蔵、早めに。"},
  {k:["コーン缶"],e:"🌽",cat:"processed",st:"room",type:"shomi",ost:"fridge",od:2,unit:"缶",tip:"開封後は別容器に移して冷蔵、早めに。"},
  {k:["わかめ"],e:"🌿",cat:"processed",st:"room",type:"shomi",unit:"袋",tip:"乾燥わかめは湿気を避けて。"},
  {k:["ジュース"],e:"🧃",cat:"drink",st:"room",type:"shomi",ost:"fridge",od:3,unit:"本",tip:"開封後は冷蔵で早めに。"},
  {k:["お菓子","チョコ","ポテトチップス"],e:"🍪",cat:"snack",st:"room",type:"shomi",unit:"袋",tip:"開封後は湿気ないよう密閉。"},
];

// レシピ(必須食材 / あると良い食材)。"A|B" はどちらか
export const RECIPES: Recipe[] = [
  {n:"親子丼",e:"🍲",need:["鶏肉","卵","玉ねぎ"],opt:["米"]},
  {n:"肉じゃが",e:"🥘",need:["じゃがいも","玉ねぎ","豚肉|牛肉"],opt:["にんじん"]},
  {n:"カレー",e:"🍛",need:["じゃがいも","玉ねぎ","にんじん","カレールー"],opt:["豚肉|牛肉|鶏肉"]},
  {n:"野菜炒め",e:"🥬",need:["キャベツ|もやし","豚肉"],opt:["にんじん","ピーマン"]},
  {n:"回鍋肉",e:"🌶️",need:["キャベツ","豚肉","ピーマン"],opt:["味噌"]},
  {n:"卵焼き",e:"🍳",need:["卵"],opt:["ねぎ"]},
  {n:"オムライス",e:"🍳",need:["卵","ケチャップ","米"],opt:["玉ねぎ","鶏肉|ソーセージ"]},
  {n:"味噌汁",e:"🥣",need:["味噌","豆腐|わかめ|大根|ねぎ"],opt:[]},
  {n:"豚汁",e:"🥣",need:["豚肉","味噌","大根|にんじん"],opt:["ねぎ"]},
  {n:"麻婆豆腐",e:"🌶️",need:["豆腐","ひき肉"],opt:["ねぎ","生姜"]},
  {n:"冷奴",e:"🧊",need:["豆腐"],opt:["ねぎ","生姜","醤油"]},
  {n:"ほうれん草のおひたし",e:"🥬",need:["ほうれん草|小松菜","醤油"],opt:[]},
  {n:"ナポリタン",e:"🍝",need:["パスタ","ケチャップ"],opt:["ソーセージ","ピーマン","玉ねぎ"]},
  {n:"きのこの和風パスタ",e:"🍝",need:["パスタ","きのこ","醤油"],opt:["バター","ベーコン"]},
  {n:"フレンチトースト",e:"🍞",need:["食パン","卵","牛乳"],opt:["バター"]},
  {n:"ポテトサラダ",e:"🥔",need:["じゃがいも","マヨネーズ"],opt:["きゅうり","にんじん","ハム"]},
  {n:"トマトと卵の炒め物",e:"🍅",need:["トマト","卵"],opt:["ねぎ"]},
  {n:"もやしナムル",e:"🌱",need:["もやし"],opt:["ごま油"]},
  {n:"鮭のホイル焼き",e:"🐟",need:["鮭"],opt:["きのこ","玉ねぎ","バター"]},
  {n:"焼きうどん",e:"🍜",need:["うどん","キャベツ"],opt:["豚肉","にんじん"]},
  {n:"ツナマヨおにぎり",e:"🍙",need:["ツナ缶","マヨネーズ","米"],opt:[]},
  {n:"白菜と豚肉のミルフィーユ鍋",e:"🍲",need:["白菜","豚肉"],opt:["きのこ"]},
  {n:"コールスロー",e:"🥗",need:["キャベツ","マヨネーズ"],opt:["にんじん","コーン缶"]},
  {n:"かぼちゃの煮物",e:"🎃",need:["かぼちゃ","醤油"],opt:["みりん"]},
];

/**
 * 冷凍の目安日数(食品データの最初の名前で引く)。
 * 0 は「冷凍に向かない」。ここにない食品は、冷凍の目安 30日で扱う。
 * いずれも家庭用冷凍庫での一般的な目安。
 */
export const FREEZE_DAYS: Record<string, number> = {
  // 野菜・果物
  "キャベツ": 30, "レタス": 0, "白菜": 30, "トマト": 30, "きゅうり": 0, "なす": 30, "ピーマン": 30,
  "にんじん": 30, "大根": 30, "玉ねぎ": 30, "じゃがいも": 0, "さつまいも": 30, "かぼちゃ": 30,
  "ほうれん草": 30, "小松菜": 30, "もやし": 14, "ねぎ": 30, "ブロッコリー": 30, "きのこ": 30,
  "生姜": 30, "にんにく": 30, "バナナ": 30, "りんご": 0, "みかん": 30,
  // 肉・魚
  "鶏肉": 30, "豚肉": 30, "牛肉": 30, "ひき肉": 14, "鮭": 30, "刺身": 14,
  "ソーセージ": 30, "ハム": 30, "ベーコン": 30,
  // 乳製品・卵・大豆
  "牛乳": 0, "ヨーグルト": 0, "卵": 0, "チーズ": 30, "バター": 30, "豆腐": 0, "納豆": 30,
  // 主食
  "食パン": 14, "うどん": 30, "米": 0, "パスタ": 0,
  // 調味料・缶詰・飲料などは冷凍しない
  "醤油": 0, "マヨネーズ": 0, "ケチャップ": 0, "ソース": 0, "ドレッシング": 0, "めんつゆ": 0, "焼肉のたれ": 0,
  "ジャム": 0, "味噌": 0, "みりん": 0, "酢": 0, "料理酒": 0, "ごま油": 0, "砂糖": 0, "コンソメ": 0,
  "カレールー": 0, "ツナ缶": 0, "トマト缶": 0, "コーン缶": 0, "わかめ": 0, "ジュース": 0, "お菓子": 0,
};

/** 冷凍するときのひとこと */
export const FREEZE_TIP: Record<string, string> = {
  "鶏肉": "小分けにしてラップ、空気を抜いて保存袋へ。下味をつけて冷凍もおすすめ。",
  "豚肉": "小分けにしてラップ、空気を抜いて保存袋へ。",
  "牛肉": "小分けにしてラップ、空気を抜いて保存袋へ。",
  "ひき肉": "薄く平らにして冷凍すると、使う分だけ折って使える。",
  "鮭": "水気を拭いて1切れずつラップ。",
  "食パン": "1枚ずつラップして保存袋へ。凍ったままトーストできる。",
  "きのこ": "石づきを取ってほぐし、洗わずに保存袋へ。凍ったまま調理できる。",
  "ねぎ": "刻んでから保存袋へ。凍ったまま使える。",
  "ほうれん草": "さっと茹でて水気を絞り、小分けにして冷凍。",
  "小松菜": "ざく切りにして生のまま冷凍もOK。",
  "ブロッコリー": "小房に分けて固めに茹でてから冷凍。",
  "バナナ": "皮をむいてラップ。スムージーやお菓子向き。",
  "トマト": "丸ごと冷凍すると、水につけると皮がつるっとむける。",
};
