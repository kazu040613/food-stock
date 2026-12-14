export type Store = "fridge" | "vege" | "freezer" | "room";
export type ItemType = "shomi" | "shohi" | "bought" | "none"; // none = 期限なし(日用品)
export type Kind = "food" | "daily";
export type Status = "expired" | "soon" | "week" | "ok";

export type Category = { id: string; name: string; icon: string };

export type Household = {
  id: string;
  name: string;
  invite_code: string;
  categories: Category[];
  check_intervals: Record<Store, number>;      // 場所別の確認の間隔(日)
  check_log: Partial<Record<Store, string>>;   // 場所別の最後に確認した日
  places?: string[];                           // 日用品の置き場所
  food_places?: string[];                      // 食品(常温)の置き場所
  created_at: string;
};

export type Member = { user_id: string; display_name: string; role: "owner" | "member" };

export type Item = {
  id: string;
  household_id: string;
  name: string;
  cat: string;
  store: Store;
  type: ItemType;
  date: string; // YYYY-MM-DD(購入日管理なら購入日)
  est: number | null; // 購入日管理の使い切り目安(日)
  qty: number;
  unit: string;
  memo: string;
  opened: boolean;
  opened_at: string | null;
  code: string | null;
  frozen_at: string | null;   // 冷凍した日
  frozen_days: number | null; // 冷凍の目安日数
  thawed_at: string | null;   // 解凍した日
  checked_at?: string | null; // ストック確認で最後に確認した日
  low_at?: string | null;     // 「そろそろなくなる」の印を付けた日
  kind?: Kind;                // 食品か日用品か(なければ食品)
  place?: string | null;      // 置き場所(日用品・常温の食品)
  due?: string | null;        // 期限の日(お知らせ用にアプリが計算して保存)
  pack_size?: number | null;  // 箱・パックの入数(例:30)。qty は中身の数
  pack_unit?: string | null;  // 箱・パック・袋など
  low_qty?: number | null;    // この数以下になったら自動で「残りわずか」+買い物リスト
  created_at: string;
};

export type Barcode = {
  household_id: string;
  code: string;
  name: string;
  cat: string;
  store: Store;
  type: ItemType;
  unit: string;
  est: number | null;
  kind?: Kind;
  place?: string | null;
  pack_size?: number | null;
  pack_unit?: string | null;
  low_qty?: number | null;
};

export type ItemDraft = Omit<Item, "id" | "household_id" | "created_at">;

/** わが家のレシピ */
export type HouseRecipe = {
  id: string;
  household_id: string;
  name: string;
  emoji: string;
  need: string[]; // 必ず使う材料
  opt: string[];  // あれば使う材料
  memo: string;   // 作り方のメモやURL
  created_at: string;
};

/** 「作った!」での減らし方 */
export type CookAction = "one" | "half" | "all" | "keep";

/** 買い物リストの1行 */
export type ShoppingItem = {
  id: string;
  household_id: string;
  name: string;
  cat: string;
  note: string;          // 数やメモ
  checked: boolean;      // カゴに入れた
  source: "manual" | "low" | "used" | "recipe";
  source_note: string;   // 「親子丼」など
  item_id: string | null;
  created_at: string;
};
