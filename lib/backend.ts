// アプリとサーバー(Cloudflare の /api)をつなぐ部品
// 前に使っていた Supabase と同じ書き方(api.from("items").select()... / api.rpc(...) / api.auth...)で使える
// ログイン情報はクッキー(サーバーだけが読める)に入っている。画面では「誰がログイン中か」だけを覚える

export type ApiErr = { message: string; code?: string | null; hint?: string | null };
export type Res<T = any> = { data: T; error: ApiErr | null }; // eslint-disable-line @typescript-eslint/no-explicit-any

export type User = { id: string; email: string; created_at: string; user_metadata: { display_name?: string } };
export type Session = { user: User; aal: "aal1" | "aal2" };
type AuthEvent = "SIGNED_IN" | "SIGNED_OUT" | "TOKEN_REFRESHED" | "MFA_CHALLENGE_VERIFIED";

export const isConfigured = true;

const SESSION_KEY = "kaioki-session";
const known: Record<string, number> = {}; // 家庭ごとの「変更の番号」

/* ---------- 通信 ---------- */
async function call<T = any>(path: string, body?: unknown): Promise<Res<T>> { // eslint-disable-line @typescript-eslint/no-explicit-any
  let r: Response;
  try {
    r = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json", "x-kaioki": "1" },
      body: JSON.stringify(body ?? {}),
    });
  } catch (e) {
    return { data: null as T, error: { message: "Failed to fetch: " + String((e as Error)?.message ?? e) } };
  }
  let j: { data?: T; error?: ApiErr; rev?: Record<string, number> } = {};
  try { j = await r.json(); } catch { /* 本文なし */ }
  if (r.status === 401 && !path.startsWith("/api/auth/")) setSession(null, "SIGNED_OUT");
  if (j.rev) {
    // 自分の書き込みで進んだ分は「読み直し」しなくてよい
    for (const [h, v] of Object.entries(j.rev)) if (known[h] === v - 1) known[h] = v;
  }
  if (!r.ok || j.error) return { data: null as T, error: j.error ?? { message: `HTTP ${r.status}` } };
  return { data: (j.data ?? null) as T, error: null };
}

/* ---------- 表の読み書き ---------- */
type Filter = { col: string; op: "eq" | "in" | "is"; val: unknown };
type Q = {
  table: string; op: "select" | "insert" | "update" | "upsert" | "delete"; columns?: string | null; filters: Filter[];
  order?: { col: string; asc: boolean }[]; limit?: number; values?: unknown; onConflict?: string; single?: "single" | "maybe";
};

class Query implements PromiseLike<Res> {
  constructor(private q: Q) {}
  select(columns = "*") {
    if (this.q.op === "select") this.q.columns = columns; else this.q.columns = columns;
    return this;
  }
  insert(values: unknown) { this.q.op = "insert"; this.q.values = values; this.q.columns = null; return this; }
  upsert(values: unknown, opts?: { onConflict?: string }) {
    this.q.op = "upsert"; this.q.values = values; this.q.columns = null; this.q.onConflict = opts?.onConflict; return this;
  }
  update(values: unknown) { this.q.op = "update"; this.q.values = values; this.q.columns = null; return this; }
  delete() { this.q.op = "delete"; this.q.columns = null; return this; }
  eq(col: string, val: unknown) { this.q.filters.push({ col, op: "eq", val }); return this; }
  in(col: string, val: unknown[]) { this.q.filters.push({ col, op: "in", val }); return this; }
  is(col: string, val: null | boolean) { this.q.filters.push({ col, op: "is", val }); return this; }
  order(col: string, opts?: { ascending?: boolean }) { (this.q.order ??= []).push({ col, asc: opts?.ascending ?? true }); return this; }
  limit(n: number) { this.q.limit = n; return this; }
  single() { this.q.single = "single"; return this; }
  maybeSingle() { this.q.single = "maybe"; return this; }

  private async run(): Promise<Res> {
    const res = await call<unknown[] | null>("/api/db", this.q);
    if (res.error || !this.q.single) return res;
    const rows = res.data ?? [];
    if (rows.length === 1) return { data: rows[0], error: null };
    if (!rows.length && this.q.single === "maybe") return { data: null, error: null };
    return { data: null, error: { message: "JSON object requested, multiple (or no) rows returned", code: "PGRST116" } };
  }
  then<A = Res, B = never>(ok?: ((v: Res) => A | PromiseLike<A>) | null, ng?: ((e: unknown) => B | PromiseLike<B>) | null) {
    return this.run().then(ok, ng);
  }
}

/* ---------- ログイン ---------- */
let current: Session | null | undefined; // undefined = まだ調べていない
let loading: Promise<Session | null> | null = null;
const listeners = new Set<(ev: AuthEvent, s: Session | null) => void>();

function setSession(s: Session | null, ev?: AuthEvent) {
  const changed = JSON.stringify(current ?? null) !== JSON.stringify(s);
  current = s;
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY);
  } catch { /* 保存できなくても動く */ }
  if (ev && (changed || ev !== "SIGNED_OUT")) for (const l of [...listeners]) l(ev, s);
}

/** 端末に保存されているログイン情報(電波がないときに開く用) */
export function storedSession(): Session | null {
  try {
    const v = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    return v?.user?.id ? (v as Session) : null;
  } catch { return null; }
}

async function fetchSession(): Promise<Session | null> {
  const r = await call<{ session: Session | null }>("/api/auth/session");
  if (r.error) {
    // 電波がない:前のログイン情報で開く(見るだけ)
    if (/fetch/i.test(r.error.message)) return storedSession();
    return current ?? null;
  }
  return r.data?.session ?? null;
}

async function afterLogin(r: Res, ev: AuthEvent = "SIGNED_IN") {
  if (r.error) return { data: { session: null, user: null }, error: r.error };
  const s = await fetchSession();
  setSession(s, ev);
  return { data: { session: s, user: s?.user ?? null }, error: null };
}

const auth = {
  async getSession(): Promise<{ data: { session: Session | null }; error: null }> {
    if (current !== undefined) return { data: { session: current }, error: null };
    loading ??= fetchSession().then((s) => { setSession(s); return s; }).finally(() => { loading = null; });
    return { data: { session: await loading }, error: null };
  },
  onAuthStateChange(cb: (ev: AuthEvent, s: Session | null) => void) {
    listeners.add(cb);
    return { data: { subscription: { unsubscribe: () => { listeners.delete(cb); } } } };
  },
  signInWithPassword: async (p: { email: string; password: string }) => afterLogin(await call("/api/auth/login", p)),
  /** 登録する。メールの確認が必要なときは session が null で返る(確認メールが届く) */
  async signUp(p: { email: string; password: string; options?: { data?: { display_name?: string }; next?: string } }) {
    const r = await call<{ confirm?: boolean } | null>("/api/auth/signup",
      { email: p.email, password: p.password, display_name: p.options?.data?.display_name ?? "", next: p.options?.next ?? "/" });
    if (!r.error && r.data?.confirm) return { data: { session: null, user: null }, error: null };
    return afterLogin(r);
  },
  /** 確認メールを送りなおしてもらう */
  resendConfirmation: (p: { email: string; password: string; next?: string }) => call("/api/auth/confirm/resend", p),
  /** 確認メールのリンクの合言葉で、確認を終えてログインする */
  confirmEmail: async (token: string) => afterLogin(await call("/api/auth/confirm", { token })),
  /** パスワード再設定のメールを送ってもらう */
  resetPasswordForEmail: (email: string) => call("/api/auth/recover", { email }),
  /** メールのリンクの合言葉が使えるか */
  checkResetToken: (token: string) => call<{ valid: boolean }>("/api/auth/reset/check", { token }),
  /** 新しいパスワードにして、この端末でログインする */
  resetPassword: async (p: { token: string; password: string }) => afterLogin(await call("/api/auth/reset", p)),
  async signOut(_opts?: { scope?: "local" | "global" }) {
    await call("/api/auth/logout").catch(() => {});
    setSession(null, "SIGNED_OUT");
    return { error: null };
  },
  async refreshSession() {
    const s = await fetchSession();
    setSession(s, s ? "TOKEN_REFRESHED" : "SIGNED_OUT");
    return { data: { session: s }, error: null };
  },
  mfa: {
    getAuthenticatorAssuranceLevel: () => call<{ currentLevel: "aal1" | "aal2"; nextLevel: "aal1" | "aal2" }>("/api/auth/mfa/aal"),
    listFactors: () => call<{ all: Factor[]; totp: Factor[] }>("/api/auth/mfa/factors"),
    enroll: (p: { factorType: "totp"; friendlyName?: string; issuer?: string }) =>
      call<{ id: string; totp: { qr_code: string; secret: string; uri: string } }>("/api/auth/mfa/enroll", p),
    async challengeAndVerify(p: { factorId: string; code: string }) {
      const r = await call("/api/auth/mfa/verify", p);
      if (!r.error) await afterLogin(r, "MFA_CHALLENGE_VERIFIED");
      return r;
    },
    unenroll: (p: { factorId: string }) => call("/api/auth/mfa/unenroll", p),
  },
};
type Factor = { id: string; friendly_name: string | null; factor_type: "totp"; status: "verified" | "unverified"; created_at: string };

/* ---------- 家族の変更を見張る(前の Supabase のリアルタイムの代わり) ---------- */
/** 家族がこの家庭を変えたら onChange を呼ぶ。画面を見ている間だけ数秒ごとに番号を確かめる */
export function watchHousehold(hid: string, onChange: () => void, everyMs = 5000) {
  let stop = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = async () => {
    if (stop) return;
    if (document.visibilityState === "visible" && navigator.onLine !== false) {
      const r = await call<Record<string, number>>("/api/rev");
      const v = r.data?.[hid];
      if (typeof v === "number") {
        const before = known[hid];
        known[hid] = v;
        if (before !== undefined && before !== v && !stop) onChange();
      }
    }
    if (!stop) timer = setTimeout(tick, everyMs);
  };
  tick();
  return () => { stop = true; clearTimeout(timer); };
}

export const api = {
  from: (table: string) => new Query({ table, op: "select", columns: "*", filters: [] }),
  rpc: <T = any>(name: string, args?: Record<string, unknown>) => call<T>(`/api/rpc/${name}`, args ?? {}), // eslint-disable-line @typescript-eslint/no-explicit-any
  functions: {
    invoke: <T = any>(name: "jan" | "notify", opts?: { body?: unknown }) => call<T>(`/api/fn/${name}`, opts?.body ?? {}), // eslint-disable-line @typescript-eslint/no-explicit-any
  },
  auth,
};
