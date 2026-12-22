"use client";
import NameParts from "./NameParts";
import CodeInput from "./CodeInput";
import { qtyOf } from "@/lib/logic";
import DateField from "./DateField";
import { hitLabel } from "@/lib/dict";
import { withIcons } from "@/lib/icons";
import Tx from "./Tx";

import { useEffect, useMemo, useRef, useState } from "react";
import { DAILY_CATS, DAILY_SUGGEST, DAILY_UNITS, dailyCat, dailyUnitOf, guessDailyCat } from "@/lib/daily";
import { addDays, catIcon, emojiOf, esc, md, qtyText, sameStock } from "@/lib/logic";
import PackFields, { lowQtyOf, noPack, packFields, packFrom, type Pack } from "./PackFields";
import { dailyIcon, iconSvg } from "@/lib/icons";
import Ico from "./Ico";
import type { Barcode, Item, ItemDraft } from "@/lib/types";
import type { ScanResult } from "./AddTab";
import PlacePicker from "./PlacePicker";

type Props = {
  items: Item[]; barcodes: Barcode[]; places: string[]; defaultPlace?: string; onSaved?: () => void;
  editing: Item | null; setEditing: (i: Item | null) => void; scan: ScanResult | null;
  onScan: () => void; onCode: (code: string) => void; onSave: (d: ItemDraft[], editingId?: string) => void; onDelete: (i: Item) => void;
  onDetail: (i: Item) => void; onAddTo: (it: Item, n: number, code?: string | null) => void; onAddPlace: (name: string) => void;
  toast: (html: string) => void;
};

const EXP_DATES: [number, string][] = [[30, "1ヶ月"], [90, "3ヶ月"], [180, "半年"], [365, "1年"], [730, "2年"]];

const empty = (place = "") => ({
  name: "", cat: "d_other", place, qty: 1, unit: "個", memo: "", code: "",
  hasExp: false, date: addDays(365),
});

const catIconId = (id: string) => ({ d_clean: "spray", d_paper: "toiletpaper", d_bath: "shampoo", d_med: "medicine", d_kitchen: "wrap", d_supply: "battery" } as Record<string, string>)[id] ?? "box";

export default function DailyAddTab(p: Props) {
  const { items, barcodes } = p;
  const [f, setF] = useState(() => empty(p.defaultPlace));
  const [picked, setPicked] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [looking, setLooking] = useState(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const draftRef = useRef<HTMLDivElement>(null);
  const editing = p.editing;
  const set = (patch: Partial<typeof f>) => setF((x) => ({ ...x, ...patch }));

  const [pack, setPack] = useState<Pack>(noPack());   // 箱・パック買い
  const [lowQty, setLowQty] = useState("");          // 残り◯で買い物リストへ
  const [autoName, setAutoName] = useState(false);
  const draftNameRef = useRef<HTMLInputElement>(null);
  const reset = () => { setAutoName(false); setF(empty(p.defaultPlace)); setPicked(false); setShowCode(false); setPack(noPack()); setLowQty(""); p.setEditing(null); };
  const scrollToDraft = () => setTimeout(() => draftRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);

  /** 名前を決めたら、分類・単位・置き場所を前回の内容や名前から入れる */
  const pick = (name: string, preset?: Partial<Barcode>) => {
    const last = items.filter((i) => i.name === name).at(-1);
    const known = preset ?? barcodes.find((b) => b.kind === "daily" && b.name === name);
    setF((x) => ({
      ...x, name,
      cat: known?.cat ?? last?.cat ?? guessDailyCat(name) ?? "d_other",
      unit: known?.unit ?? last?.unit ?? dailyUnitOf(name) ?? "個",
      place: p.defaultPlace || known?.place || last?.place || x.place || "",
    }));
    // 前に箱で買ったもの・前の「残り◯」を引きつぐ
    const ps = known?.pack_size ?? last?.pack_size;
    setPack(ps ? { ...packFrom({ pack_size: ps, pack_unit: known?.pack_unit ?? last?.pack_unit }), packs: 1 } : noPack());
    const lq = known?.low_qty ?? last?.low_qty;
    setLowQty(lq != null ? String(lq) : "");
    setPicked(true);
    scrollToDraft();
  };

  // 編集開始
  useEffect(() => {
    if (!editing) return;
    setF({ name: editing.name, cat: editing.cat, place: editing.place ?? "", qty: editing.qty, unit: editing.unit,
      memo: editing.memo, code: editing.code ?? "", hasExp: editing.type !== "none", date: editing.type !== "none" ? editing.date : addDays(365) });
    setPack(packFrom(editing)); setLowQty(editing.low_qty != null ? String(editing.low_qty) : "");
    setPicked(true); setShowCode(Boolean(editing.code));
    scrollToDraft();
  }, [editing]);

  // バーコードを読み取ったとき
  useEffect(() => {
    if (!p.scan) return;
    const known = barcodes.find((b) => b.code === p.scan!.code);
    p.setEditing(null);
    setLooking(Boolean(p.scan.pending));
    if (p.scan.pending) {
      setF({ ...empty(p.defaultPlace), code: p.scan.code }); pick(""); setAutoName(true); setShowCode(true);
      return;
    }
    if (!p.scan.update || known) setF(empty(p.defaultPlace));
    if (known) {
      pick(known.name, known);
      p.toast(`${emojiOf({ ...known, kind: "daily" }, [], 22)} ${esc(known.name)}<br>数を確認して登録してね`);
    } else {
      setPicked(false);
      const hit = p.scan.hit;
      if (hit && p.scan.late && f.name.trim()) {
        // 待っている間に名前を入れていたら、上書きせずに知らせるだけ
        p.toast(`🔍 ${hitLabel(hit)}では<br><b>${esc(hit.name)}</b> でした(入れた名前のままでも大丈夫)`);
        return;
      } else if (hit) {
        pick(hit.name, { ...hit, kind: "daily" });
        p.toast(`🔍 ${hitLabel(hit)}で見つかりました<br><b>${esc(hit.name)}</b>(名前が違ったら直してね)`);
      } else {
        p.toast(p.scan.offline ? "📴 電波がないため探せませんでした<br>名前を入れてください"
          : p.scan.slow ? "⏳ 商品データベースの返事が遅れています<br>自動で調べ直します(そのまま待つか、名前を入れてね)"
          : "✏️ まだ辞書にない商品です<br>パッケージの名前を入れてね(次からは自動で出ます)");
        if (!p.scan.update) { pick(""); setAutoName(true); }
        setTimeout(() => draftNameRef.current?.focus(), 400);
      }
    }
    setF((x) => ({ ...x, code: p.scan!.code }));
    setShowCode(true);
  }, [p.scan]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = () => {
    const name = f.name.trim();
    if (!name) { (picked ? draftNameRef : nameRef).current?.focus(); return; }
    const pf = packFields(pack, qtyOf(f.qty));
    const draft: ItemDraft = {
      name, cat: f.cat, store: "room", type: f.hasExp ? "shomi" : "none", date: f.hasExp ? f.date || addDays(365) : addDays(0),
      est: null, qty: pf.qty, unit: f.unit.trim() || "個", memo: f.memo.trim(),
      pack_size: pf.pack_size, pack_unit: pf.pack_unit, low_qty: lowQtyOf(lowQty),
      opened: false, opened_at: null, code: f.code.trim() || null,
      frozen_at: null, frozen_days: null, thawed_at: null, kind: "daily", place: f.place || null,
    };
    if (editing) p.onSave([draft], editing.id); else p.onSave([draft]);
    reset();
    if (!editing) p.onSaved?.();
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  /* ----- 候補 ----- */
  const known = useMemo(
    () => [...new Set([...items.map((i) => i.name), ...barcodes.filter((b) => b.kind === "daily").map((b) => b.name), ...DAILY_SUGGEST.map(([n]) => n)])],
    [items, barcodes],
  );
  const q = f.name.trim();
  const cands = !picked && q ? known.filter((n) => n.includes(q) || q.includes(n)).slice(0, 5) : [];
  // よく使う日用品を固定で出す(登録済みの物は候補に出さない)
  const suggest = DAILY_SUGGEST.map(([n]) => n);
  const iconOf = (n: string, size = 20) => iconSvg(dailyIcon(n) ?? catIconId(items.find((i) => i.name === n)?.cat ?? guessDailyCat(n) ?? "d_other"), size);

  const cat = dailyCat(f.cat);
  const dups = picked ? sameStock(items, f.name, editing?.id) : [];
  const lows = items.filter((i) => i.low_at);
  const soon = items.filter((i) => i.type !== "none" && i.date <= addDays(30)).sort((a, b) => a.date.localeCompare(b.date));

  return (
    <div className="tab on">
      <div className="scan">
        <button className="scan-btn" onClick={p.onScan}>
          <span className="ic"><Ico h={withIcons("📷", 30)} /></span>
          <span><b>バーコードで登録</b><small>カメラをかざすだけ</small></span>
        </button>
        <button className="key-btn" onClick={() => setShowCode((s) => !s)}><span><Ico h={withIcons("⌨️", 18)} /></span>番号</button>
      </div>
      {showCode && (
        <CodeInput value={f.code} onChange={(v) => set({ code: v })} onLookup={p.onCode}
          status={looking ? "🔍 探しています…" : undefined} />
      )}

      {p.defaultPlace && !editing && <div className="preset-bar"><Tx s={`📍「${p.defaultPlace}」に追加します`} size={16} /></div>}
      <div className={"search-box" + (q ? " has" : "")}>
        <span className="lead"><Ico h={withIcons("🔍", 22)} /></span>
        <input ref={nameRef} placeholder="日用品の名前(例:トイレットペーパー)" autoComplete="off" value={f.name}
          onChange={(e) => { set({ name: e.target.value }); if (!editing) setPicked(false); }}
          onKeyDown={(e) => { if (e.key === "Enter" && q) pick(q); }} />
        <button className="clear" onClick={reset} aria-label="クリア">✕</button>
      </div>

      {cands.length > 0 || (!picked && q) ? (
        <div className="candidates show">
          {cands.map((n) => (
            <button key={n} className="cand" onClick={() => pick(n)}><span className="e"><Ico h={iconOf(n, 24)} /></span>{n}</button>
          ))}
          {!cands.includes(q) && <button className="cand" onClick={() => pick(q)}><span className="e">➕</span>「{q}」で登録</button>}
        </div>
      ) : null}
      {!q && !picked && (
        <div className="chips">
          {suggest.map((n) => (
            <button key={n} className="chip" onClick={() => pick(n)}><span className="e"><Ico h={iconOf(n)} /></span>{n}</button>
          ))}
        </div>
      )}

      {picked && (
        <div ref={draftRef} className={"draft card show" + (editing ? " editing" : "")}>
          {editing && <div className="edit-bar"><Ico h={withIcons("✏️", 18)} /> 編集中 <button onClick={reset}>やめる</button></div>}
          <div className="draft-head">
            <div className="big-emoji"><Ico h={dailyIcon(f.name) ? iconOf(f.name, 44) : catIcon(cat, 44)} /></div>
            <div><div className="nm">{f.name || <span className="nm-empty">{looking ? "🔍 探しています…" : "名前を入れてください"}</span>}</div></div>
          </div>

          <div className="draft-name">
            <div className="dn-label">名前(メーカー → 商品名 → 内容量)</div>
            <NameParts ref={draftNameRef} compact noPreview value={f.name}
              onChange={(v) => set(autoName ? { name: v, cat: guessDailyCat(v) ?? f.cat, unit: dailyUnitOf(v) ?? f.unit } : { name: v })} />
          </div>

          {!editing && dups.length > 0 && (
            <div className="dup-box">
              <b>⚠ すでにストックにあります</b>
              {dups.map((d) => (
                <div key={d.id} className="dup-row">
                  <span><Ico h={emojiOf(d, [], 18)} /> {d.name}<small><Tx s={d.place ? `📍${d.place}・` : ""} size={14} />{qtyText(d)}<Tx s={d.low_at ? "・🛒残りわずか" : ""} /></small></span>
                  <button onClick={() => { p.onAddTo(d, packFields(pack, qtyOf(f.qty)).qty, f.code.trim() || null); reset(); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
                    これに＋{packFields(pack, qtyOf(f.qty)).qty}
                  </button>
                </div>
              ))}
              <small className="dup-note">別の物として登録するときは、そのまま下の「登録する」を押してください</small>
            </div>
          )}

          <div className="block">
            <div className="block-h"><b>種類</b></div>
            <div className="chips" style={{ marginTop: 6 }}>
              {DAILY_CATS.map((c) => (
                <button key={c.id} className={"chip" + (f.cat === c.id ? " on" : "")} onClick={() => { setAutoName(false); set({ cat: c.id }); }}>
                  <span className="e"><Ico h={catIcon(c, 18)} /></span>{c.name}
                </button>
              ))}
            </div>
          </div>

          <div className="block">
            <div className="block-h"><b><Ico h={withIcons("📍", 18)} /> 置き場所</b></div>
            <PlacePicker places={p.places} value={f.place} onChange={(v) => set({ place: v })} onAdd={p.onAddPlace} />
          </div>

          {!pack.on && <div className="block row">
            <div className="stepper">
              <button onClick={() => set({ qty: f.qty > 1 ? Math.round((f.qty - 1) * 100) / 100 : 0.5 })}>−</button>
              <input type="number" inputMode="decimal" min={0.5} step="any" value={f.qty} onChange={(e) => set({ qty: Number(e.target.value) })} />
              <span className="unit">{f.unit || "個"}</span>
              <button onClick={() => set({ qty: Math.round((f.qty + 1) * 100) / 100 })}>＋</button>
            </div>
            <label className="pill-select" style={{ marginLeft: "auto" }}>
              <span>単位:{f.unit}</span>
              <select value={DAILY_UNITS.includes(f.unit) ? f.unit : ""} onChange={(e) => set({ unit: e.target.value })}>
                {!DAILY_UNITS.includes(f.unit) && <option value="">{f.unit}</option>}
                {DAILY_UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </label>
          </div>}
          <div className="block">
            <PackFields pack={pack} setPack={setPack} unit={f.unit} units={DAILY_UNITS} setUnit={(u) => set({ unit: u })} lowQty={lowQty} setLowQty={setLowQty} />
          </div>

          <div className="block">
            <label className="toggle" style={{ marginLeft: 0 }}>
              <input type="checkbox" checked={f.hasExp} onChange={(e) => set({ hasExp: e.target.checked })} />
              <span className="sw" />期限がある(薬・電池・防災用品など)
            </label>
            {f.hasExp && (
              <>
                <div className="dates" style={{ marginTop: 8 }}>
                  {EXP_DATES.map(([n, l]) => {
                    const v = addDays(n);
                    return (
                      <button key={n} className={"dchip" + (v === f.date ? " on" : "")} onClick={() => set({ date: v })}>
                        {l}<small>{md(v)}</small>
                      </button>
                    );
                  })}
                </div>
                <DateField label="期限" value={f.date} onChange={(v) => set({ date: v })} />
              </>
            )}
          </div>

          <div className="fields" style={{ marginTop: 10 }}>
            <div className="f" style={{ gridColumn: "1 / -1" }}><label>メモ</label>
              <input value={f.memo} placeholder="香りの種類、買うお店など" onChange={(e) => set({ memo: e.target.value })} /></div>
          </div>

          <button className="save" onClick={save}>{editing ? "保存する" : "登録する"}</button>
          {editing && <button className="del" onClick={() => { p.onDelete(editing); reset(); }}>この日用品を削除</button>}
        </div>
      )}

      {!picked && (lows.length > 0 || soon.length > 0) && (
        <div className="card" style={{ marginTop: 14 }}>
          {lows.length > 0 && (
            <>
              <div className="h2" style={{ marginTop: 0 }}><Ico h={withIcons("🛒", 18)} /> そろそろなくなる</div>
              <div className="list">
                {lows.map((i) => (
                  <button key={i.id} className="item" onClick={() => p.onDetail(i)}>
                    <span className="e"><Ico h={emojiOf(i, [], 28)} /></span>
                    <span className="body"><span className="nm"><span>{i.name}</span></span>
                      <span className="meta" style={{ display: "block" }}><Tx s={i.place ? `📍${i.place} · ` : ""} size={14} />{qtyText(i)}</span></span>
                  </button>
                ))}
              </div>
            </>
          )}
          {soon.length > 0 && (
            <>
              <div className="h2"><Ico h={withIcons("⏰", 18)} /> 期限が1ヶ月以内</div>
              <div className="list">
                {soon.map((i) => (
                  <button key={i.id} className="item" onClick={() => p.onDetail(i)}>
                    <span className="e"><Ico h={emojiOf(i, [], 28)} /></span>
                    <span className="body"><span className="nm"><span>{i.name}</span></span>
                      <span className="meta" style={{ display: "block" }}>期限 {md(i.date)}<Tx s={i.place ? ` · 📍${i.place}` : ""} size={14} /></span></span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
