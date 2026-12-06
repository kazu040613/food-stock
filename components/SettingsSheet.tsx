"use client";
import { withIcons } from "@/lib/icons";

import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import Sheet from "./Sheet";
import DeleteAccount from "./DeleteAccount";
import type { Category, Household, Member, Store } from "@/lib/types";
import { intervalOf, PLACE_NAME, storeIcon, STORES } from "@/lib/logic";
import Ico from "./Ico";
import NotifySection from "./NotifySection";
import MfaSection from "./MfaSection";

export default function SettingsSheet({ session, household, members, simple, onSimple, onClose, onHousehold, onLeft, toast }: {
  session: Session; household: Household; members: Member[]; simple: boolean; onSimple: (v: boolean) => void;
  onClose: () => void; onHousehold: (h: Household) => void; onLeft: () => void; toast: (html: string) => void;
}) {
  const [show, setShow] = useState(false);
  const [name, setName] = useState(household.name);
  const [cats, setCats] = useState<Category[]>(household.categories.map((c) => ({ ...c })));
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [iv, setIv] = useState<Record<Store, number>>(() =>
    Object.fromEntries(STORES.map((st) => [st, intervalOf(household, st)])) as Record<Store, number>);
  useEffect(() => { requestAnimationFrame(() => setShow(true)); }, []);
  // アプリの持ち主(マサカズ)にだけ「管理者用ページ」のボタンを出す
  const [isOwner, setIsOwner] = useState(false);
  useEffect(() => { supabase.rpc("am_i_app_owner").then(({ data }) => setIsOwner(data === true)); }, []);

  const close = () => { setShow(false); setTimeout(onClose, 220); };
  const link = typeof window !== "undefined" ? `${window.location.origin}/?invite=${household.invite_code}` : "";
  const code = household.invite_code.match(/.{1,4}/g)?.join("-") ?? household.invite_code;

  const copy = async (text: string, what: string) => {
    try { await navigator.clipboard.writeText(text); toast(`${what}をコピーしました`); }
    catch { toast("コピーできませんでした。長押ししてコピーしてください"); }
  };
  const message = `「${household.name}」のかいおきに参加してね\n招待コード:${code}\n${link}`;
  const share = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: "かいおきへの招待", text: message }); } catch {}
    } else copy(message, "招待メッセージ");
  };
  const regen = async () => {
    const { data, error } = await supabase.rpc("regenerate_invite", { p_household: household.id });
    if (error) { toast("作り直せませんでした"); return; }
    onHousehold({ ...household, invite_code: data as string });
    toast("招待コードを作り直しました。古いコードとリンクは使えなくなります");
  };
  const saveName = async () => {
    const n = name.trim() || "わが家";
    const { error } = await supabase.from("households").update({ name: n }).eq("id", household.id);
    if (!error) { onHousehold({ ...household, name: n }); toast("世帯名を変更しました"); }
  };
  const saveCats = async () => {
    let next = cats.filter((c) => c.name.trim()).map((c) => ({ ...c, name: c.name.trim(), icon: c.icon.trim() || "🏷️" }));
    if (!next.find((c) => c.id === "other")) next = [...next, { id: "other", name: "その他", icon: "📦" }];
    const removed = household.categories.filter((c) => !next.find((n) => n.id === c.id)).map((c) => c.id);
    const { error } = await supabase.from("households").update({ categories: next }).eq("id", household.id);
    if (error) { toast("保存できませんでした"); return; }
    if (removed.length) await supabase.from("items").update({ cat: "other" }).eq("household_id", household.id).in("cat", removed);
    onHousehold({ ...household, categories: next });
    toast("カテゴリを保存しました");
  };
  const saveIntervals = async () => {
    const next = Object.fromEntries(STORES.map((st) => [st, Math.max(1, Math.round(Number(iv[st]) || 1))])) as Record<Store, number>;
    const { error } = await supabase.from("households").update({ check_intervals: next }).eq("id", household.id);
    if (error) { toast("保存できませんでした"); return; }
    onHousehold({ ...household, check_intervals: next });
    toast("確認の間隔を保存しました");
  };
  const leave = async () => {
    const { error } = await supabase.from("household_members").delete()
      .eq("household_id", household.id).eq("user_id", session.user.id);
    if (error) { toast("抜けられませんでした"); return; }
    onClose(); onLeft();
  };

  const inputStyle = { padding: 10, border: "1px solid var(--line)", borderRadius: 10, fontSize: 15 } as const;

  return (
    <Sheet open={show} onClose={close}>
        <div className="nm" style={{ fontSize: 18, fontWeight: 900 }}><Ico h={withIcons("⚙️", 18)} /> 設定</div>

        <div className="h2"><Ico h={withIcons("✨", 18)} /> 見た目 <span className="sub">このスマホだけ</span></div>
        <label className="simple-toggle">
          <span><b>シンプルモード</b><small>はじめての人や、むずかしい操作が苦手な人向けに、画面をすっきりさせて文字を大きくします</small>
            <dl className="simple-detail">
              <dt>できること</dt>
              <dd>食品・日用品の登録(バーコード・名前)/「使った」「使い切った」/「そろそろなくなる」/買い物リスト/期限のお知らせ</dd>
              <dt>隠れるもの</dt>
              <dd>レシピ/冷凍・解凍/半分使った/開封/ストック確認/カテゴリ・保存場所の選択(保存場所は食品に合わせて自動で決まります)</dd>
              <dt>大事なこと</dt>
              <dd>データは消えません。オフにすれば、いつでも元の画面に戻ります。この設定はこのスマホだけで、家族のスマホは変わりません。</dd>
            </dl>
          </span>
          <span className="toggle" style={{ marginLeft: 0 }}>
            <input type="checkbox" checked={simple} onChange={(e) => { onSimple(e.target.checked); toast(e.target.checked ? "シンプルモードにしました" : "ふつうのモードに戻しました"); }} />
            <span className="sw" />
          </span>
        </label>

        <div className="h2"><Ico h={withIcons("🏠", 18)} /> 世帯</div>
        <div className="row">
          <input style={{ ...inputStyle, flex: 1 }} value={name} onChange={(e) => setName(e.target.value)} />
          <button className="act" style={{ padding: "10px 14px" }} onClick={saveName}>保存</button>
        </div>

        <div className="h2"><Ico h={withIcons("⏰", 18)} /> お知らせ <span className="sub">このスマホの設定</span></div>
        <NotifySection householdId={household.id} toast={toast} />

        <div className="h2">🔐 2段階認証 <span className="sub">ログインの守り・あなたのアカウント</span></div>
        <MfaSection toast={toast} />

        <div className="h2">👪 家族を招待 <span className="sub">コードかリンクで参加</span></div>
        <div className="invite-code" onClick={() => copy(household.invite_code, "招待コード")}>
          <small>招待コード(タップでコピー)</small>
          <b>{code}</b>
        </div>
        <div className="tip" style={{ marginTop: 8, wordBreak: "break-all", userSelect: "all", fontSize: 12 }}>{link}</div>
        <div className="actions">
          <button className="act primary" onClick={share}>📤 送る</button>
          <button className="act" onClick={() => copy(link, "招待リンク")}>🔗 リンクをコピー</button>
          <button className="act full" style={{ fontWeight: 500, fontSize: 13 }} onClick={regen}>🔄 招待コードを作り直す(古いコード・リンクは無効に)</button>
        </div>

        <div className="h2">メンバー <span className="sub">{members.length}人</span></div>
        <div className="recent">
          {members.map((m) => (
            <div key={m.user_id} className="recent-item">
              <span className="e">{m.role === "owner" ? "👑" : "🙂"}</span>
              <div>{m.display_name || "(名前なし)"}{m.user_id === session.user.id && <small>(あなた)</small>}</div>
            </div>
          ))}
        </div>

        <div className="h2"><Ico h={withIcons("🧹", 18)} /> ストック確認の間隔 <span className="sub">この日数ごとにお知らせ</span></div>
        <div className="iv-grid">
          {STORES.map((st) => (
            <label key={st} className="iv-row">
              <span><Ico h={storeIcon(st, 18)} /> {PLACE_NAME[st]}</span>
              <input type="number" min={1} value={iv[st]} onChange={(e) => setIv({ ...iv, [st]: Number(e.target.value) })} />
              <small>日ごと</small>
            </label>
          ))}
        </div>
        <div className="actions"><button className="act primary full" onClick={saveIntervals}>間隔を保存</button></div>

        <div className="h2"><Ico h={withIcons("🏷️", 18)} /> カテゴリ <span className="sub">削除した分の食品は「その他」へ</span></div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {cats.map((c, n) => (
            <div key={c.id} className="row">
              <input style={{ ...inputStyle, width: 52, textAlign: "center" }} maxLength={2} value={c.icon}
                onChange={(e) => setCats(cats.map((x, j) => (j === n ? { ...x, icon: e.target.value } : x)))} />
              <input style={{ ...inputStyle, flex: 1 }} value={c.name}
                onChange={(e) => setCats(cats.map((x, j) => (j === n ? { ...x, name: e.target.value } : x)))} />
              {c.id === "other" ? <span style={{ width: 36 }} /> : (
                <button style={{ width: 36, height: 36, borderRadius: 10, background: "var(--soft)" }}
                  onClick={() => setCats(cats.filter((_, j) => j !== n))}>✕</button>
              )}
            </div>
          ))}
        </div>
        <div className="actions">
          <button className="act" onClick={() => {
            const i = cats.findIndex((c) => c.id === "other");
            const add = { id: crypto.randomUUID().slice(0, 8), name: "新しいカテゴリ", icon: "🏷️" };
            setCats(i < 0 ? [...cats, add] : [...cats.slice(0, i), add, ...cats.slice(i)]);
          }}>＋ 追加</button>
          <button className="act primary" onClick={saveCats}>保存</button>
        </div>

        {isOwner && (
          <>
            <div className="h2">🛠 管理者 <span className="sub">あなただけに表示</span></div>
            <a className="act full owner-link" href="/admin">管理者用ページを開く →</a>
          </>
        )}

        <div className="h2">👤 アカウント</div>
        <div className="note" style={{ marginTop: 0 }}>{session.user.email}</div>
        <div className="actions">
          <button className="act" onClick={() => supabase.auth.signOut()}>ログアウト</button>
          {!confirmLeave
            ? <button className="act" style={{ color: "var(--red)" }} onClick={() => setConfirmLeave(true)}>世帯から抜ける</button>
            : <button className="act" style={{ background: "var(--red)", color: "#fff" }} onClick={leave}>本当に抜ける</button>}
        </div>
        <DeleteAccount alone={members.length <= 1} />
        <p className="auth-links"><a href="/terms" target="_blank" rel="noopener">利用規約</a>・<a href="/privacy" target="_blank" rel="noopener">プライバシーポリシー</a></p>
        <p className="credit">商品情報:TanaHaru Networks</p>
        <button className="del" style={{ color: "var(--sub)" }} onClick={close}>閉じる</button>
    </Sheet>
  );
}
