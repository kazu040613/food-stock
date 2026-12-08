// ログイン・2段階認証(Supabase Auth の代わり)
// ・ログイン情報はクッキー(HttpOnly)に入れたランダムな合言葉。データベースには SHA-256 だけを保存
// ・パスワードは PBKDF2(SHA-256・10万回)。Supabase から移した bcrypt は、ログインできたときに作り直す
// ・2段階認証を登録した人は、ログイン後15分以内に6桁のコードを入れないとログアウト(Supabase と同じ設定)
import bcrypt from "bcryptjs";
import { renderSVG } from "uqr";
import type { D1Database, Env } from "./env";
import { sendMail } from "./mail";
import { ApiError, b64u, nowIso, sameBytes, sha256hex, uuid } from "./util";

export const COOKIE = "kaioki_sid";
const SESSION_DAYS = 90;
const AAL1_LIMIT_MIN = 15;
const PBKDF2_ITER = 100_000; // Cloudflare Workers の上限

export type User = { id: string; email: string; display_name: string; created_at: string };
export type Session = { sid: string; aal: "aal1" | "aal2"; created_at: string; user: User };

/* ---------- パスワード ---------- */
async function pbkdf2(password: string, salt: Uint8Array, iter: number) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: salt as Uint8Array<ArrayBuffer>, iterations: iter }, key, 256));
}
export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${PBKDF2_ITER}$${b64u.enc(salt)}$${b64u.enc(await pbkdf2(password, salt, PBKDF2_ITER))}`;
}
/** 合っていれば true。needsRehash = 古い形式(bcrypt)なので作り直したい */
export async function checkPassword(password: string, stored: string): Promise<{ ok: boolean; needsRehash: boolean }> {
  if (stored.startsWith("pbkdf2$")) {
    const [, iter, salt, hash] = stored.split("$");
    const got = await pbkdf2(password, b64u.dec(salt), Number(iter));
    return { ok: sameBytes(got, b64u.dec(hash)), needsRehash: false };
  }
  if (/^\$2[aby]\$/.test(stored)) {
    const ok = await bcrypt.compare(password, stored);
    return { ok, needsRehash: ok };
  }
  return { ok: false, needsRehash: false };
}

/* ---------- 回数の制限 ---------- */
async function tooMany(db: D1Database, k: string, max: number, minutes: number) {
  const since = new Date(Date.now() - minutes * 60_000).toISOString();
  const r = await db.prepare("select count(*) n from auth_attempts where k = ? and at > ?").bind(k, since).first<{ n: number }>();
  return (r?.n ?? 0) >= max;
}
const noteFailStmt = (db: D1Database, k: string) => db.prepare("insert into auth_attempts (k) values (?)").bind(k);
const noteFail = (db: D1Database, k: string) => noteFailStmt(db, k).run();

/* ---------- ログイン情報(セッション) ---------- */
function parseCookie(req: Request, name: string) {
  const c = req.headers.get("cookie") ?? "";
  for (const part of c.split(/;\s*/)) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i) === name) return decodeURIComponent(part.slice(i + 1));
  }
  return null;
}
export function sessionCookie(token: string | null, secure: boolean) {
  const base = `${COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
  return token ? `${base}; Max-Age=${SESSION_DAYS * 86400}` : `${base}; Max-Age=0`;
}

export async function createSession(db: D1Database, userId: string, aal: "aal1" | "aal2" = "aal1") {
  const token = b64u.enc(crypto.getRandomValues(new Uint8Array(32)));
  const exp = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  await db.prepare("insert into sessions (id, user_id, aal, expires_at) values (?, ?, ?, ?)").bind(await sha256hex(token), userId, aal, exp).run();
  return token;
}

/** リクエストのクッキーから、ログイン中の人を調べる(いなければ null) */
export async function getSession(db: D1Database, req: Request): Promise<Session | null> {
  const token = parseCookie(req, COOKIE);
  if (!token || token.length > 100) return null;
  const sid = await sha256hex(token);
  const r = await db.prepare(
    `select s.id sid, s.aal, s.created_at, s.expires_at, s.last_seen, u.id, u.email, u.display_name, u.created_at ucreated,
            exists (select 1 from mfa_factors f where f.user_id = u.id and f.status = 'verified') has_mfa
     from sessions s join users u on u.id = s.user_id where s.id = ?`,
  ).bind(sid).first<{ sid: string; aal: "aal1" | "aal2"; created_at: string; expires_at: string; last_seen: string; id: string; email: string; display_name: string; ucreated: string; has_mfa: number }>();
  if (!r) return null;
  const now = Date.now();
  const expired = Date.parse(r.expires_at) < now
    || (r.aal === "aal1" && r.has_mfa && Date.parse(r.created_at) < now - AAL1_LIMIT_MIN * 60_000);
  if (expired) {
    await db.prepare("delete from sessions where id = ?").bind(sid).run();
    return null;
  }
  // 使っている間は期限をのばす(1日に1回だけ書く)
  if (Date.parse(r.last_seen) < now - 86400_000) {
    await db.prepare("update sessions set last_seen = ?, expires_at = ? where id = ?")
      .bind(nowIso(), new Date(now + SESSION_DAYS * 86400_000).toISOString(), sid).run();
  }
  return { sid, aal: r.aal, created_at: r.created_at, user: { id: r.id, email: r.email, display_name: r.display_name, created_at: r.ucreated } };
}

/** アプリに返すログイン情報(Supabase の session.user と同じ形) */
export const publicSession = (s: Session) => ({
  user: { id: s.user.id, email: s.user.email, created_at: s.user.created_at, user_metadata: { display_name: s.user.display_name } },
  aal: s.aal,
});

/* ---------- 登録・ログイン・ログアウト ---------- */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function signUp(db: D1Database, email: string, password: string, displayName: string) {
  email = String(email ?? "").trim().toLowerCase();
  password = String(password ?? "");
  if (!EMAIL_RE.test(email) || email.length > 254) throw new ApiError("Unable to validate email address: invalid format", 400);
  if (password.length < 6) throw new ApiError("Password should be at least 6 characters.", 422);
  if (password.length > 200) throw new ApiError("Password is too long", 422);
  if (await tooMany(db, "signup", 30, 60)) throw new ApiError("Email rate limit exceeded", 429);
  const exists = await db.prepare("select 1 from users where email = ?").bind(email).first();
  if (exists) throw new ApiError("User already registered", 422);
  const id = uuid();
  await db.batch([
    db.prepare("insert into users (id, email, password_hash, display_name, last_sign_in_at) values (?, ?, ?, ?, ?)")
      .bind(id, email, await hashPassword(password), String(displayName ?? "").trim().slice(0, 40), nowIso()),
    db.prepare("insert into auth_attempts (k) values ('signup')"),
  ]);
  return createSession(db, id);
}

export async function signIn(db: D1Database, email: string, password: string) {
  email = String(email ?? "").trim().toLowerCase();
  const k = "login:" + email;
  if (await tooMany(db, k, 10, 15)) throw new ApiError("Too many requests. For security purposes, please wait.", 429);
  const u = await db.prepare("select id, password_hash from users where email = ?").bind(email).first<{ id: string; password_hash: string }>();
  const res = u ? await checkPassword(String(password ?? ""), u.password_hash) : { ok: false, needsRehash: false };
  if (!u || !res.ok) {
    await noteFail(db, k);
    throw new ApiError("Invalid login credentials", 400);
  }
  const upd = res.needsRehash
    ? db.prepare("update users set password_hash = ?, last_sign_in_at = ? where id = ?").bind(await hashPassword(password), nowIso(), u.id)
    : db.prepare("update users set last_sign_in_at = ? where id = ?").bind(nowIso(), u.id);
  await upd.run();
  return createSession(db, u.id);
}

export const signOut = (db: D1Database, s: Session) => db.prepare("delete from sessions where id = ?").bind(s.sid).run();

/* ---------- パスワードの再設定(メールのリンク) ---------- */
const RESET_MIN = 30;

/**
 * 再設定のメールを送る。登録のないメールでも同じ返事にする(誰が使っているかを知られないため)
 * 返り値:送ったリンクの合言葉(テスト用。登録がなければ null)
 */
export async function requestReset(env: Env, email: string, appUrl: string): Promise<string | null> {
  const db = env.DB;
  email = String(email ?? "").trim().toLowerCase();
  if (!EMAIL_RE.test(email) || email.length > 254) throw new ApiError("Unable to validate email address: invalid format", 400);
  if (!env.RESEND_API_KEY) throw new ApiError("Email sending is not configured", 503, "mail_not_ready");
  // 同じメールには1時間に3回まで・全体で1時間に100回まで
  if (await tooMany(db, "reset:" + email, 3, 60) || await tooMany(db, "reset", 100, 60)) {
    throw new ApiError("Email rate limit exceeded", 429);
  }
  await db.batch([noteFailStmt(db, "reset:" + email), noteFailStmt(db, "reset")]);
  const u = await db.prepare("select id from users where email = ?").bind(email).first<{ id: string }>();
  if (!u) return null;
  const token = b64u.enc(crypto.getRandomValues(new Uint8Array(32)));
  const exp = new Date(Date.now() + RESET_MIN * 60_000).toISOString();
  await db.batch([
    db.prepare("delete from password_resets where user_id = ?").bind(u.id), // 古いリンクは使えなくする
    db.prepare("insert into password_resets (id, user_id, expires_at) values (?, ?, ?)").bind(await sha256hex(token), u.id, exp),
  ]);
  const link = `${appUrl.replace(/\/+$/, "")}/reset#${token}`;
  await sendMail(env, email, "【かいおき】パスワードの再設定",
    `かいおき をご利用いただきありがとうございます。\n\n` +
    `下のリンクを開いて、新しいパスワードを決めてください。\n${link}\n\n` +
    `・このリンクは${RESET_MIN}分間だけ使えます。\n` +
    `・心あたりがないときは、このメールは消してください。パスワードは変わりません。\n\n` +
    `かいおき(MJ Works)`);
  return token;
}

/** リンクの合言葉が使えるか(画面を開いたときに確かめる) */
export async function checkReset(db: D1Database, token: string) {
  token = String(token ?? "");
  if (!token || token.length > 100) return false;
  const r = await db.prepare("select expires_at from password_resets where id = ?").bind(await sha256hex(token)).first<{ expires_at: string }>();
  return Boolean(r && Date.parse(r.expires_at) > Date.now());
}

/** 新しいパスワードにする。ほかの端末のログインはすべて消し、この端末でログインした状態にする */
export async function resetPassword(db: D1Database, token: string, password: string) {
  token = String(token ?? "");
  password = String(password ?? "");
  if (await tooMany(db, "resetpw", 50, 15)) throw new ApiError("Too many requests. For security purposes, please wait.", 429);
  if (password.length < 6) throw new ApiError("Password should be at least 6 characters.", 422);
  if (password.length > 200) throw new ApiError("Password is too long", 422);
  const id = token && token.length <= 100 ? await sha256hex(token) : "";
  const r = id ? await db.prepare("select user_id, expires_at from password_resets where id = ?").bind(id).first<{ user_id: string; expires_at: string }>() : null;
  if (!r || Date.parse(r.expires_at) <= Date.now()) {
    await noteFail(db, "resetpw");
    throw new ApiError("Reset link is invalid or has expired", 400, "reset_invalid");
  }
  // 1回しか使えない:消せた人だけが先へ進む
  const del = await db.prepare("delete from password_resets where id = ?").bind(id).run();
  if (!del.meta?.changes) throw new ApiError("Reset link is invalid or has expired", 400, "reset_invalid");
  await db.batch([
    db.prepare("update users set password_hash = ?, last_sign_in_at = ? where id = ?").bind(await hashPassword(password), nowIso(), r.user_id),
    db.prepare("delete from sessions where user_id = ?").bind(r.user_id),
    db.prepare("delete from password_resets where user_id = ?").bind(r.user_id),
  ]);
  return createSession(db, r.user_id);
}

/* ---------- 2段階認証(TOTP) ---------- */
const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const b32enc = (u: Uint8Array) => {
  let bits = 0, val = 0, out = "";
  for (const x of u) {
    val = (val << 8) | x; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
};
const b32dec = (s: string) => {
  const out: number[] = [];
  let bits = 0, val = 0;
  for (const c of s.replace(/=+$/, "").toUpperCase()) {
    const i = B32.indexOf(c);
    if (i < 0) continue;
    val = (val << 5) | i; bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return new Uint8Array(out);
};

export async function totpAt(secret: string, step: number) {
  const key = await crypto.subtle.importKey("raw", b32dec(secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const msg = new Uint8Array(8);
  new DataView(msg.buffer).setUint32(4, step >>> 0);
  new DataView(msg.buffer).setUint32(0, Math.floor(step / 2 ** 32));
  const h = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

type Factor = { id: string; user_id: string; secret: string; friendly_name: string | null; status: string; last_step: number | null; created_at: string };

export async function listFactors(db: D1Database, s: Session) {
  const { results } = await db.prepare("select id, friendly_name, status, created_at from mfa_factors where user_id = ? order by created_at")
    .bind(s.user.id).all<Pick<Factor, "id" | "friendly_name" | "status" | "created_at">>();
  const all = results.map((f) => ({ ...f, factor_type: "totp" }));
  return { all, totp: all.filter((f) => f.status === "verified") };
}

export async function aal(db: D1Database, s: Session) {
  const f = await db.prepare("select 1 from mfa_factors where user_id = ? and status = 'verified'").bind(s.user.id).first();
  return { currentLevel: s.aal, nextLevel: f ? "aal2" : "aal1" };
}

export async function enroll(db: D1Database, s: Session, friendlyName: string, issuer = "かいおき") {
  const n = await db.prepare("select count(*) n from mfa_factors where user_id = ?").bind(s.user.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= 10) throw new ApiError("Maximum number of factors reached", 422);
  const secret = b32enc(crypto.getRandomValues(new Uint8Array(20)));
  const id = uuid();
  await db.prepare("insert into mfa_factors (id, user_id, secret, friendly_name) values (?, ?, ?, ?)")
    .bind(id, s.user.id, secret, String(friendlyName ?? "").slice(0, 60) || null).run();
  const label = encodeURIComponent(`${issuer}:${s.user.email}`);
  const uri = `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
  return { id, type: "totp", totp: { secret, uri, qr_code: "data:image/svg+xml;utf-8," + renderSVG(uri, { border: 2 }) } };
}

/** 6桁のコードを確かめる。合えば登録を仕上げ、このログインを aal2 にする */
export async function verify(db: D1Database, s: Session, factorId: string, code: string) {
  const k = "mfa:" + s.user.id;
  if (await tooMany(db, k, 6, 5)) throw new ApiError("Too many requests. For security purposes, please wait.", 429);
  const f = await db.prepare("select * from mfa_factors where id = ? and user_id = ?").bind(factorId, s.user.id).first<Factor>();
  if (!f) throw new ApiError("Factor not found", 404);
  const c = String(code ?? "").trim();
  const now = Math.floor(Date.now() / 30_000);
  let hit: number | null = null;
  if (/^\d{6}$/.test(c)) {
    for (const st of [now - 1, now, now + 1]) if ((await totpAt(f.secret, st)) === c && (f.last_step ?? -1) < st) hit = st;
  }
  if (hit === null) {
    await noteFail(db, k);
    throw new ApiError("Invalid TOTP code entered", 422);
  }
  await db.batch([
    db.prepare("update mfa_factors set status = 'verified', last_step = ? where id = ?").bind(hit, f.id),
    db.prepare("update sessions set aal = 'aal2' where id = ?").bind(s.sid),
  ]);
}

export async function unenroll(db: D1Database, s: Session, factorId: string) {
  const f = await db.prepare("select status from mfa_factors where id = ? and user_id = ?").bind(factorId, s.user.id).first<{ status: string }>();
  if (!f) throw new ApiError("Factor not found", 404);
  if (f.status === "verified" && s.aal !== "aal2") throw new ApiError("AAL2 required to unenroll verified factor", 403);
  await db.prepare("delete from mfa_factors where id = ?").bind(factorId).run();
}
