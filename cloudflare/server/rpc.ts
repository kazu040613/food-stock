// アプリから呼ぶ関数(Supabase の supabase.rpc(...) の代わり)。中身は前の SQL の関数と同じ決まり
import type { D1Database } from "./env";
import type { Session } from "./auth";
import { effective, listedCodes, lookup } from "./dict";
import { bumpRev } from "./rest";
import { nkey, ApiError, forbidden, isJanLike, isUuid, jstToday, nfkc, nowIso, randomFrom, uuid } from "./util";

type Args = Record<string, unknown>;
type Ctx = { db: D1Database; s: Session; me: string };

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // 0 O 1 I を除く32文字
export const newInviteCode = () => randomFrom(INVITE_ALPHABET, 12);
export const normalizeInvite = (p: unknown) => String(p ?? "").replace(/^.*invite=/, "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
const newContributorCode = () => randomFrom("0123456789ABCDEF", 10);

const str = (v: unknown) => (v == null ? "" : String(v));
const isMember = async (db: D1Database, me: string, hid: string) =>
  Boolean(await db.prepare("select 1 from household_members where household_id = ? and user_id = ?").bind(hid, me).first());
const isOwner = async ({ db, me }: Ctx) => Boolean(await db.prepare("select 1 from app_owner where user_id = ?").bind(me).first());
async function requireOwner(c: Ctx) { if (!(await isOwner(c))) throw forbidden(); }
async function requireOwnerMfa(c: Ctx) {
  await requireOwner(c);
  if (c.s.aal !== "aal2") throw new ApiError("mfa required", 403, "42501", "2段階認証でログインしてください");
}
const myContributor = (c: Ctx) =>
  c.db.prepare("select * from dict_contributors where user_id = ?").bind(c.me).first<{ is_admin: number; active: number; invite_code: string }>();
const nameOf = (db: D1Database, uid: string | null) =>
  uid ? db.prepare("select display_name from household_members where user_id = ? order by joined_at limit 1").bind(uid).first<{ display_name: string }>().then((r) => r?.display_name ?? "") : Promise.resolve("");

/* ---------- 世帯 ---------- */
async function createHousehold(db: D1Database, me: string, name: unknown, display: unknown) {
  const id = uuid();
  await db.batch([
    db.prepare("insert into households (id, name, invite_code) values (?, ?, ?)").bind(id, str(name).trim() || "わが家", newInviteCode()),
    db.prepare("insert into household_members (household_id, user_id, display_name, role) values (?, ?, ?, 'owner')").bind(id, me, str(display)),
  ]);
  return id;
}

/* ---------- 辞書 ---------- */
async function dictStatus(c: Ctx) {
  const [me, listed, mine] = await Promise.all([
    myContributor(c),
    listedCodes(c.db),
    c.db.prepare("select count(distinct code) n from barcode_votes where household_id in (select household_id from household_members where user_id = ?)").bind(c.me).first<{ n: number }>(),
  ]);
  return {
    role: me ? (me.active ? (me.is_admin ? "admin" : "contributor") : "stopped") : "none",
    code: me?.active ? me.invite_code : null,
    listed: listed.length,
    mine: mine?.n ?? 0,
  };
}

async function overrideWrite(db: D1Database, code: string, action: string, row: Record<string, unknown> | null) {
  const cur = await db.prepare("select * from dict_overrides where code = ?").bind(code).first<Record<string, unknown>>();
  const asJson = (r: Record<string, unknown> | null) => (r ? JSON.stringify({ ...r, hidden: Boolean(r.hidden) }) : null);
  if (!row) await db.prepare("delete from dict_overrides where code = ?").bind(code).run();
  else {
    await db.prepare(
      `insert into dict_overrides (code, name, kind, cat, store, unit, hidden, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?)
       on conflict (code) do update set name = excluded.name, kind = excluded.kind, cat = excluded.cat, store = excluded.store,
         unit = excluded.unit, hidden = excluded.hidden, updated_at = excluded.updated_at`,
    ).bind(code, row.name ?? null, row.kind ?? null, row.cat ?? null, row.store ?? null, row.unit ?? null, row.hidden ? 1 : 0, nowIso()).run();
  }
  const after = await db.prepare("select * from dict_overrides where code = ?").bind(code).first<Record<string, unknown>>();
  await db.prepare("insert into dict_admin_log (code, action, before, after) values (?, ?, ?, ?)").bind(code, action, asJson(cur), asJson(after)).run();
}

async function adminDictSet(c: Ctx, a: Args) {
  await requireOwnerMfa(c);
  const code = str(a.p_code);
  const n = str(a.p_name).replace(/\s+/g, " ").trim();
  const kind = a.p_kind == null ? "food" : str(a.p_kind);
  if (!isJanLike(code)) throw new ApiError("bad code");
  if (n.length < 1 || n.length > 80) throw new ApiError("bad name");
  if (!["food", "daily"].includes(kind)) throw new ApiError("bad kind");
  if (a.p_store != null && !["fridge", "freezer", "vege", "room"].includes(str(a.p_store))) throw new ApiError("bad store");
  await overrideWrite(c.db, code, "edit", {
    name: n, kind, cat: str(a.p_cat).trim() || null, store: a.p_store ?? null, unit: str(a.p_unit).trim() || null, hidden: false,
  });
}

/* ---------- 管理者用のまとめ ---------- */
export async function appHealth(db: D1Database) {
  const { results } = await db.prepare("select key, value from app_config where key like 'cron_%'").all<{ key: string; value: string }>();
  const cfg = Object.fromEntries(results.map((r) => [r.key, r.value]));
  return {
    cron_active: true,
    cron_last_run: cfg.cron_last_run ?? null,
    cron_last_status: cfg.cron_last_status ?? null,
    http_status: null,
    http_at: null,
    http_error: cfg.cron_last_error ?? null,
    now: nowIso(),
  };
}

async function adminStats(c: Ctx) {
  await requireOwner(c);
  const db = c.db;
  const ago = (days: number) => new Date(Date.now() - days * 86400_000).toISOString();
  const n = async (sql: string, ...args: unknown[]) => (await db.prepare(sql).bind(...args).first<{ n: number }>())?.n ?? 0;
  const perDay = async (table: string) => (await db.prepare(
    `select substr(datetime(created_at, '+9 hours'), 1, 10) day, count(*) n from ${table} where created_at > ? group by 1 order by 1`,
  ).bind(ago(14)).all<{ day: string; n: number }>()).results;
  const today = jstToday();
  const since30 = jstToday(new Date(Date.now() - 30 * 86400_000));
  const features = (await db.prepare("select feature, count(distinct household_id) n from feature_days where day > ? group by feature").bind(since30).all<{ feature: string; n: number }>()).results;
  const scans = (await db.prepare("select result, sum(n) n from scan_days where day > ? group by result").bind(since30).all<{ result: string; n: number }>()).results;
  // 協力者の登録のうち、商品情報APIの名前と同じ物(APIをやめるときに見直す目安)
  const pairs = (await db.prepare(
    "select v.code, v.nkey, c.display_name, c.name from barcode_votes v join jan_cache c on c.code = v.code and c.found = 1 where v.source = 'dict'",
  ).all<{ code: string; nkey: string; display_name: string | null; name: string | null }>()).results;
  const sameAsApi = new Set(pairs.filter((p) => [p.display_name, p.name].some((x) => x && nkey(x) === p.nkey)).map((p) => p.code)).size;
  return {
    scans30: Object.fromEntries(scans.map((r) => [r.result, r.n])),
    dict_same_api: sameAsApi,
    households: await n("select count(*) n from households"),
    households_active7: await n("select count(distinct household_id) n from items where updated_at > ?", ago(7)),
    members: await n("select count(*) n from household_members"),
    users: await n("select count(*) n from users"),
    users_new14: await perDay("users"),
    items_food: await n("select count(*) n from items where coalesce(kind, 'food') <> 'daily'"),
    items_daily: await n("select count(*) n from items where kind = 'daily'"),
    items_new7_food: await n("select count(*) n from items where coalesce(kind, 'food') <> 'daily' and created_at > ?", ago(7)),
    items_new7_daily: await n("select count(*) n from items where kind = 'daily' and created_at > ?", ago(7)),
    items_new14: await perDay("items"),
    shopping_open: await n("select count(*) n from shopping_items where checked = 0"),
    barcodes: await n("select count(*) n from barcodes"),
    dict_codes: await n("select count(distinct code) n from barcode_votes"),
    dict_listed: (await listedCodes(db)).length,
    dict_entries: await n("select count(*) n from dict_entries"),
    contributors: await n("select count(*) n from dict_contributors where active = 1"),
    push_subs: await n("select count(*) n from push_subscriptions where enabled = 1"),
    push_sent_today: await n("select count(*) n from push_subscriptions where enabled = 1 and last_sent = ?", today),
    jan_found: await n("select count(*) n from jan_cache where found = 1"),
    jan_not_found: await n("select count(*) n from jan_cache where found = 0"),
    jan_calls24: await n("select count(*) n from jan_calls where at > ?", ago(1)),
    households_using: await n("select count(distinct household_id) n from items"),
    push_households: await n("select count(distinct household_id) n from push_subscriptions where enabled = 1"),
    features30: Object.fromEntries(features.map((f) => [f.feature, f.n])),
    reports_open: await n("select count(*) n from dict_reports where status = 'open'"),
    health: await appHealth(db),
    now: nowIso(),
  };
}

/* ---------- 関数の一覧 ---------- */
export const RPC: Record<string, (c: Ctx, a: Args) => Promise<unknown>> = {
  async create_household(c, a) {
    return createHousehold(c.db, c.me, a.p_name, a.p_display_name);
  },

  async join_household(c, a) {
    const h = await c.db.prepare("select id from households where invite_code = ?").bind(normalizeInvite(a.p_code)).first<{ id: string }>();
    if (!h) throw new ApiError("invalid invite code");
    await c.db.prepare("insert or ignore into household_members (household_id, user_id, display_name) values (?, ?, ?)").bind(h.id, c.me, str(a.p_display_name)).run();
    await bumpRev(c.db, [h.id]);
    return h.id;
  },

  async regenerate_invite(c, a) {
    const hid = str(a.p_household);
    if (!(await isMember(c.db, c.me, hid))) throw new ApiError("forbidden", 403, "42501");
    const code = newInviteCode();
    await c.db.prepare("update households set invite_code = ?, rev = rev + 1 where id = ?").bind(code, hid).run();
    return code;
  },

  async delete_my_account(c) {
    const { results } = await c.db.prepare("select household_id, role from household_members where user_id = ?").bind(c.me).all<{ household_id: string; role: string }>();
    for (const h of results) {
      const heir = await c.db.prepare("select user_id from household_members where household_id = ? and user_id <> ? order by joined_at limit 1")
        .bind(h.household_id, c.me).first<{ user_id: string }>();
      if (!heir) {
        await c.db.prepare("delete from households where id = ?").bind(h.household_id).run();
      } else {
        await c.db.batch([
          ...(h.role === "owner" ? [c.db.prepare("update household_members set role = 'owner' where household_id = ? and user_id = ?").bind(h.household_id, heir.user_id)] : []),
          c.db.prepare("delete from household_members where household_id = ? and user_id = ?").bind(h.household_id, c.me),
          c.db.prepare("update households set rev = rev + 1 where id = ?").bind(h.household_id),
        ]);
      }
    }
    await c.db.prepare("delete from users where id = ?").bind(c.me).run();
    return null;
  },

  async am_i_app_owner(c) {
    return isOwner(c);
  },

  async barcode_lookup(c, a) {
    return lookup(c.db, c.me, str(a.p_code));
  },

  async dict_status(c) {
    return dictStatus(c);
  },

  async dict_join(c, a) {
    if (await myContributor(c)) return dictStatus(c); // すでに参加済み(止められた人はそのまま)
    const inviter = await c.db.prepare("select user_id from dict_contributors where invite_code = ? and active = 1").bind(str(a.p_code).trim().toUpperCase()).first<{ user_id: string }>();
    if (!inviter) throw new ApiError("invalid code");
    await c.db.prepare("insert into dict_contributors (user_id, invited_by, invite_code) values (?, ?, ?)").bind(c.me, inviter.user_id, newContributorCode()).run();
    return dictStatus(c);
  },

  async dict_contributors(c) {
    const me = await myContributor(c);
    if (!me?.is_admin || !me.active) return [];
    const { results } = await c.db.prepare("select * from dict_contributors order by created_at").all<{ user_id: string; invited_by: string | null; active: number; is_admin: number; created_at: string }>();
    return Promise.all(results.map(async (r) => ({
      user_id: r.user_id,
      name: await nameOf(c.db, r.user_id),
      invited_by_name: await nameOf(c.db, r.invited_by),
      active: Boolean(r.active),
      is_admin: Boolean(r.is_admin),
      votes: (await c.db.prepare("select count(distinct code) n from barcode_votes where household_id in (select household_id from household_members where user_id = ?)").bind(r.user_id).first<{ n: number }>())?.n ?? 0,
      created_at: r.created_at,
    })));
  },

  async dict_set_active(c, a) {
    const me = await myContributor(c);
    if (!me?.is_admin || !me.active) throw new ApiError("not admin", 403, "42501");
    await c.db.prepare("update dict_contributors set active = ? where is_admin = 0 and (user_id = ? or (? and invited_by = ?))")
      .bind(a.p_active ? 1 : 0, str(a.p_user), a.p_with_invited ? 1 : 0, str(a.p_user)).run();
    return null;
  },

  async dict_listed_entry(c, a) {
    const e = await effective(c.db, str(a.p_code));
    if (!e || e.reason === "hidden" || !e.name) return [];
    const { name, kind, cat, store, unit, pack_size, pack_unit, reason, updated_at } = e;
    return [{ name, kind, cat, store, unit, pack_size, pack_unit, reason, updated_at }];
  },

  async dict_report(c, a) {
    const me = await myContributor(c);
    if (!me?.active) throw new ApiError("contributors only", 403, "42501");
    const code = str(a.p_code);
    const s = str(a.p_suggest).replace(/\s+/g, " ").trim();
    const note = str(a.p_note).trim() || null;
    if (!isJanLike(code)) throw new ApiError("bad code");
    if (s.length < 1 || s.length > 80) throw new ApiError("bad name");
    if (note && note.length > 200) throw new ApiError("bad note");
    const e = await effective(c.db, code);
    if (!e || e.reason === "hidden") throw new ApiError("not listed");
    const open = await c.db.prepare("select count(*) n from dict_reports where reporter = ? and status = 'open'").bind(c.me).first<{ n: number }>();
    if ((open?.n ?? 0) >= 30) throw new ApiError("too many");
    await c.db.prepare(
      `insert into dict_reports (code, reporter, shown_name, suggest, note) values (?, ?, ?, ?, ?)
       on conflict (code, reporter) where status = 'open'
       do update set suggest = excluded.suggest, note = excluded.note, shown_name = excluded.shown_name, created_at = ?`,
    ).bind(code, c.me, e.name, s, note, nowIso()).run();
    return null;
  },

  /* ----- 管理者用ページ ----- */
  async admin_stats(c) {
    return adminStats(c);
  },

  async admin_reports(c, a) {
    await requireOwner(c);
    const status = a.p_status == null ? "open" : str(a.p_status);
    const id = a.p_id == null ? null : Number(a.p_id);
    const { results } = await c.db.prepare(
      `select * from dict_reports where (? is not null and id = ?) or (? is null and (? = 'all' or status = ?))
       order by case when status = 'open' then 0 else 1 end, coalesce(resolved_at, created_at) desc limit 200`,
    ).bind(id, id, id, status, status).all<{ id: number; code: string; reporter: string; shown_name: string; suggest: string; note: string | null; status: string; created_at: string; resolved_at: string | null }>();
    return Promise.all(results.map(async (r) => ({
      id: r.id, code: r.code, shown_name: r.shown_name,
      current_name: (await effective(c.db, r.code))?.name ?? null,
      suggest: r.suggest, note: r.note, reporter_name: await nameOf(c.db, r.reporter),
      status: r.status, created_at: r.created_at, resolved_at: r.resolved_at,
    })));
  },

  async admin_report_resolve(c, a) {
    await requireOwnerMfa(c);
    const r = await c.db.prepare("select * from dict_reports where id = ?").bind(Number(a.p_id)).first<{ id: number; code: string; suggest: string; status: string }>();
    if (!r) throw new ApiError("not found");
    if (r.status !== "open") throw new ApiError("already resolved");
    if (a.p_apply) {
      const e = await effective(c.db, r.code);
      await adminDictSet(c, { p_code: r.code, p_name: str(a.p_name).trim() || r.suggest, p_kind: e?.kind ?? "food", p_cat: e?.cat, p_store: e?.store, p_unit: e?.unit });
    }
    await c.db.prepare("update dict_reports set status = ?, resolved_at = ? where id = ?").bind(a.p_apply ? "done" : "dismissed", nowIso(), r.id).run();
    return null;
  },

  async admin_dict_list(c, a) {
    await requireOwner(c);
    const q = str(a.p_q).trim();
    const limit = Math.min(Math.max(Math.trunc(Number(a.p_limit ?? 50)) || 50, 1), 200);
    const over = (await c.db.prepare("select code from dict_overrides").all<{ code: string }>()).results.map((r) => r.code);
    const codes = [...new Set([...(await listedCodes(c.db)), ...over])];
    const qn = nfkc(q)!.toLowerCase();
    const rows = [];
    for (const code of codes) {
      const e = await effective(c.db, code);
      if (!e) continue;
      if (q && !code.startsWith(q) && !nfkc(e.name)!.toLowerCase().includes(qn)) continue;
      rows.push({ code, name: e.name, kind: e.kind, cat: e.cat, store: e.store, unit: e.unit, reason: e.reason, contributor: e.contributor, updated_at: e.updated_at });
    }
    rows.sort((x, y) => (y.updated_at ?? "").localeCompare(x.updated_at ?? ""));
    return rows.slice(0, limit);
  },

  async admin_dict_set(c, a) {
    await adminDictSet(c, a);
    return null;
  },

  async admin_dict_hide(c, a) {
    await requireOwnerMfa(c);
    const code = str(a.p_code);
    const cur = await c.db.prepare("select * from dict_overrides where code = ?").bind(code).first<Record<string, unknown>>();
    const hide = Boolean(a.p_hidden);
    if (!hide && (!cur || !cur.hidden)) return null;
    if (!hide && cur?.name == null) await overrideWrite(c.db, code, "unhide", null); // 隠しただけなら行ごと消して元どおり
    else await overrideWrite(c.db, code, hide ? "hide" : "unhide", { ...(cur ?? { code }), hidden: hide });
    return null;
  },

  async admin_dict_clear(c, a) {
    await requireOwnerMfa(c);
    const code = str(a.p_code);
    if (await c.db.prepare("select 1 from dict_overrides where code = ?").bind(code).first()) await overrideWrite(c.db, code, "clear", null);
    return null;
  },

  async admin_dict_log(c, a) {
    await requireOwner(c);
    const limit = Math.min(Math.max(Math.trunc(Number(a.p_limit ?? 30)) || 30, 1), 200);
    const { results } = await c.db.prepare("select * from dict_admin_log order by id desc limit ?").bind(limit).all<{ before: string | null; after: string | null }>();
    return results.map((r) => ({ ...r, before: r.before ? JSON.parse(r.before) : null, after: r.after ? JSON.parse(r.after) : null }));
  },

  async admin_dict_undo(c, a) {
    await requireOwnerMfa(c);
    const r = await c.db.prepare("select * from dict_admin_log where id = ?").bind(Number(a.p_id)).first<{ code: string; before: string | null }>();
    if (!r) throw new ApiError("not found");
    await overrideWrite(c.db, r.code, "undo", r.before ? JSON.parse(r.before) : null);
    return null;
  },

  async admin_contributors(c) {
    await requireOwner(c);
    const { results } = await c.db.prepare("select * from dict_contributors order by is_admin desc, created_at").all<{ user_id: string; invited_by: string | null; active: number; is_admin: number; created_at: string }>();
    return Promise.all(results.map(async (r) => ({
      user_id: r.user_id,
      name: await nameOf(c.db, r.user_id),
      invited_by_name: await nameOf(c.db, r.invited_by),
      active: Boolean(r.active),
      is_admin: Boolean(r.is_admin),
      dict_count: (await c.db.prepare("select count(*) n from dict_entries where household_id in (select household_id from household_members where user_id = ?)").bind(r.user_id).first<{ n: number }>())?.n ?? 0,
      created_at: r.created_at,
    })));
  },

  async admin_contributor_set(c, a) {
    await requireOwnerMfa(c);
    if (!isUuid(a.p_user)) throw new ApiError("bad user");
    await c.db.prepare("update dict_contributors set active = ? where user_id = ? and is_admin = 0").bind(a.p_active ? 1 : 0, a.p_user).run();
    return null;
  },
};

export async function runRpc(db: D1Database, s: Session, name: string, args: Args) {
  const fn = Object.prototype.hasOwnProperty.call(RPC, name) ? RPC[name] : undefined;
  if (!fn) throw new ApiError(`function ${name} does not exist`, 404, "PGRST202");
  return fn({ db, s, me: s.user.id }, args ?? {});
}
