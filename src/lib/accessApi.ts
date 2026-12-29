/**
 * Shared Google sign-in for Stocks, Fact Check, Exam Prep and Resolver (backend `access` app, arp/access/...).
 *
 * Anyone with a Google account may sign in. The first sign-in registers them with every app and 30 minutes of use
 * a day (shared by the apps); the admin panel -> Access changes a person's apps and daily minutes.
 *
 * Flow: startGoogleSignIn() sends the browser to Google with redirect_uri = <site>/auth/google/callback. Google
 * sends it back there (GoogleCallbackPage) with a one-time code, which the backend exchanges for one session token.
 * The token (and the user's apps + today's usage) is kept in localStorage and sent in the `token` header by every
 * one of those apps. The backend re-checks it on every request: a 401 means the session ended, the app was taken
 * away, or today's minutes are used up (refreshAccess() tells which).
 *
 * QuickChat and Anonymous are not part of this; they keep their own access.
 */
const BASE: string = import.meta.env.VITE_API_BASE_URL; // e.g. http://localhost:8000/arp/
const STORE_KEY = "arp_access_session";
const STATE_KEY = "arp_google_signin";
export const GOOGLE_CALLBACK_PATH = "/auth/google/callback";

export type AccessAppId = "stocks" | "factcheck" | "examprep" | "finance" | "file-analyser" | "resolver" | "india";

export interface AccessUsage {
  limit_minutes: number | null; // null = unlimited
  used_minutes: number;
  remaining_minutes: number | null;
  limit_reached: boolean;
  resets_at: string;
}

export interface AccessUser {
  email: string;
  name: string;
  picture: string;
  /** The apps usable right now (ticked by the admin and not expired), each with its own expiry. */
  apps: { id: AccessAppId; label: string; path: string; expires_at: string | null }[];
  usage: AccessUsage;
  /** Apps with a daily limit of their own (not part of `usage`). */
  app_usage?: Partial<Record<AccessAppId, AccessUsage>>;
}

export interface AccessSession {
  token: string;
  user: AccessUser;
}

export class AccessHttpError extends Error {
  status: number;
  data: unknown;
  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

// ---------------------------------------------------------------- storage
export function readAccess(): AccessSession | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const s = raw ? (JSON.parse(raw) as AccessSession) : null;
    return s && typeof s.token === "string" && s.token && s.user ? s : null;
  } catch {
    return null;
  }
}

export function readAccessToken(): string {
  return readAccess()?.token || "";
}

export function storeAccess(session: AccessSession | null) {
  try {
    if (session?.token) localStorage.setItem(STORE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORE_KEY);
  } catch {
    /* storage unavailable */
  }
}

/** Today's minutes that count for this app: its own, or the ones shared by the apps. */
export const usageFor = (app: AccessAppId, user: AccessUser): AccessUsage => user.app_usage?.[app] ?? user.usage;

/** True when the saved session lists this app. The backend still decides on every request. */
export function hasApp(app: AccessAppId, session: AccessSession | null = readAccess()): boolean {
  return !!session?.user.apps.some((a) => a.id === app);
}

// ---------------------------------------------------------------- transport
async function request<T>(method: string, path: string, token = "", body?: unknown): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${BASE}access/${path}`, {
      method,
      headers: { "Content-Type": "application/json", token },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new AccessHttpError(0, "Could not reach the server.");
  }
  const json = await resp.json().catch(() => null);
  if (!resp.ok) {
    const msg = json?.messages?.[0] ?? json?.detail ?? `Request failed (${resp.status})`;
    throw new AccessHttpError(resp.status, String(msg), json?.data);
  }
  return (json?.data ?? null) as T;
}

export const accessApi = {
  googleConfig: () => request<{ client_id: string; auth_url: string; configured: boolean }>("GET", "google/config/"),
  google: (code: string, redirect_uri: string) => request<AccessSession>("POST", "google/", "", { code, redirect_uri }),
  /** Does not count usage; user.usage says how many of today's minutes are left. */
  session: (token: string) => request<{ user: AccessUser }>("GET", "session/", token),
};

/** Checks the saved session with the backend and keeps the stored apps / usage fresh. Null when it ended. */
export async function refreshAccess(): Promise<AccessSession | null> {
  const saved = readAccess();
  if (!saved) return null;
  try {
    const { user } = await accessApi.session(saved.token);
    const fresh = { token: saved.token, user };
    storeAccess(fresh);
    return fresh;
  } catch (e) {
    if (e instanceof AccessHttpError && e.status === 401) storeAccess(null);
    return saved; // server unreachable: keep it, the app will find out
  }
}

export function signOutEverywhere() {
  storeAccess(null);
}

// ---------------------------------------------------------------- Google redirect
function redirectUri() {
  return `${window.location.origin}${GOOGLE_CALLBACK_PATH}`;
}

/** Sends the browser to Google. After sign-in it comes back to `returnTo` (default: the current page). */
export async function startGoogleSignIn(returnTo = window.location.pathname + window.location.search) {
  const cfg = await accessApi.googleConfig();
  if (!cfg.configured || !cfg.client_id) throw new AccessHttpError(503, "Google sign-in is not set up yet.");
  const buf = new Uint8Array(24);
  crypto.getRandomValues(buf);
  const state = Array.from(buf, (b) => b.toString(16).padStart(2, "0")).join("");
  sessionStorage.setItem(STATE_KEY, JSON.stringify({ state, returnTo }));
  const params = new URLSearchParams({
    client_id: cfg.client_id,
    redirect_uri: redirectUri(),
    response_type: "code",
    scope: "openid email profile",
    state,
    prompt: "select_account",
  });
  window.location.assign(`${cfg.auth_url}?${params}`);
}

/** On the callback page: checks `state`, exchanges the code. Returns where to go next. */
export async function completeGoogleSignIn(params: URLSearchParams): Promise<string> {
  let saved: { state?: string; returnTo?: string } = {};
  try {
    saved = JSON.parse(sessionStorage.getItem(STATE_KEY) || "{}");
  } catch {
    /* ignore */
  }
  sessionStorage.removeItem(STATE_KEY);
  const returnTo = saved.returnTo && saved.returnTo.startsWith("/") && !saved.returnTo.startsWith("//") ? saved.returnTo : "/";
  if (params.get("error")) throw new AccessHttpError(400, "Google sign-in was cancelled.");
  const code = params.get("code");
  if (!code || !saved.state || params.get("state") !== saved.state) {
    throw new AccessHttpError(400, "This sign-in link is not valid any more. Please try again.");
  }
  const session = await accessApi.google(code, redirectUri());
  storeAccess(session);
  return returnTo;
}

// ---------------------------------------------------------------- display
export function minutesText(m: number) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

export function resetsText(iso: string) {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });
}
