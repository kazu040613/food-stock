"use client";
import Tx from "./Tx";

import { useEffect, useState } from "react";
import Sheet from "./Sheet";
import type { HouseRecipe, Item } from "@/lib/types";

type Ing = { name: string; required: boolean };
export type RecipeDraft = { name: string; emoji: string; need: string[]; opt: string[]; memo: string };

/** わが家のレシピを追加・編集する */
export default function RecipeEditSheet({ open, editing, items, onClose, onSave, onDelete }: {
  open: boolean; editing: HouseRecipe | null; items: Item[];
  onClose: () => void; onSave: (d: RecipeDraft, id?: string) => void; onDelete: (r: HouseRecipe) => void;
}) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🍳");
  const [ings, setIngs] = useState<Ing[]>([]);
  const [memo, setMemo] = useState("");
  const [newIng, setNewIng] = useState("");
  const [err, setErr] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(editing?.name ?? "");
    setEmoji(editing?.emoji ?? "🍳");
    setIngs(editing ? [...editing.need.map((n) => ({ name: n, required: true })), ...editing.opt.map((n) => ({ name: n, required: false }))] : []);
    setMemo(editing?.memo ?? "");
    setNewIng(""); setErr(""); setConfirmDel(false);
  }, [open, editing]);

  const addIng = (n: string) => {
    const v = n.trim();
    if (!v || ings.some((i) => i.name === v)) { setNewIng(""); return; }
    setIngs((x) => [...x, { name: v, required: true }]);
    setNewIng("");
  };
  const stockNames = [...new Set(items.map((i) => i.name))].filter((n) => !ings.some((i) => i.name === n)).slice(0, 12);

  const save = () => {
    if (!name.trim()) { setErr("料理名を入れてください"); return; }
    const all = newIng.trim() && !ings.some((i) => i.name === newIng.trim()) ? [...ings, { name: newIng.trim(), required: true }] : ings;
    if (!all.length) { setErr("材料を1つ以上入れてください"); return; }
    onSave({
      name: name.trim(), emoji: emoji.trim() || "🍳",
      need: all.filter((i) => i.required).map((i) => i.name),
      opt: all.filter((i) => !i.required).map((i) => i.name),
      memo: memo.trim(),
    }, editing?.id);
  };

  const inputStyle = { padding: 10, border: "1px solid var(--line)", borderRadius: 10, fontSize: 15, background: "#fff" } as const;

  return (
    <Sheet open={open} onClose={onClose}>
      <div className="nm" style={{ fontSize: 18, fontWeight: 900 }}><Tx s={editing ? "✏️ レシピを編集" : "🏠 わが家のレシピを追加"} /></div>
      {err && <div className="err" style={{ marginTop: 10 }}>{err}</div>}

      <div className="h2">料理名</div>
      <div className="row">
        <input style={{ ...inputStyle, width: 56, textAlign: "center" }} maxLength={2} value={emoji} onChange={(e) => setEmoji(e.target.value)} />
        <input style={{ ...inputStyle, flex: 1 }} value={name} placeholder="例:お好み焼き" onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="h2">材料 <span className="sub">「必須」は作るのに必ず使うもの</span></div>
      <div className="ing-list">
        {ings.map((g, n) => (
          <div key={g.name} className="ing-row">
            <span className="ing-name">{g.name}</span>
            <button className={"ing-req" + (g.required ? " on" : "")}
              onClick={() => setIngs((x) => x.map((y, j) => (j === n ? { ...y, required: !y.required } : y)))}>
              {g.required ? "必須" : "あれば"}
            </button>
            <button className="ing-del" onClick={() => setIngs((x) => x.filter((_, j) => j !== n))} aria-label="削除">✕</button>
          </div>
        ))}
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <input style={{ ...inputStyle, flex: 1 }} value={newIng} placeholder="材料を入力(例:キャベツ)"
          onChange={(e) => setNewIng(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addIng(newIng); }} />
        <button className="act" style={{ padding: "10px 14px" }} onClick={() => addIng(newIng)}>追加</button>
      </div>
      {stockNames.length > 0 && (
        <div className="chips" style={{ marginTop: 8 }}>
          {stockNames.map((n) => <button key={n} className="chip" onClick={() => addIng(n)}>＋{n}</button>)}
        </div>
      )}

      <div className="h2">メモ <span className="sub">作り方やレシピのURLなど</span></div>
      <textarea style={{ ...inputStyle, width: "100%", minHeight: 80, fontFamily: "inherit" }} value={memo}
        placeholder="例:キャベツは千切り。生地は卵1個に粉100g" onChange={(e) => setMemo(e.target.value)} />

      <button className="save" onClick={save}>{editing ? "保存する" : "追加する"}</button>
      {editing && (!confirmDel
        ? <button className="del" onClick={() => setConfirmDel(true)}>このレシピを削除</button>
        : <button className="del" style={{ fontWeight: 700 }} onClick={() => onDelete(editing)}>本当に削除する</button>)}
    </Sheet>
  );
}
