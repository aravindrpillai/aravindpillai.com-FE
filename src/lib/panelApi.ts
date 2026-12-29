/**
 * Client for the admin panel backend (arp/panel/...).
 *
 * Login sends the admin password (ADMIN_PANEL_PW in the backend env file) once and gets a signed
 * session token back; only that token is kept (sessionStorage, so closing the tab signs out).
 */
const BASE: string = import.meta.env.VITE_API_BASE_URL; // e.g. http://localhost:8000/arp/
const TOKEN_KEY = "admin_panel_session";

export class PanelHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function readPanelToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function storePanelToken(token: string) {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
}

export async function panelRequest<T>(method: string, path: string, token: string, body?: unknown): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${BASE}panel/${path}`, {
      method,
      credentials: "include", // the visitor cookie, so sign-in attempts are logged under the right user
      headers: { "Content-Type": "application/json", token },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new PanelHttpError(0, "Could not reach the server.");
  }
  const json = await resp.json().catch(() => null);
  if (!resp.ok) {
    const msg = json?.messages?.[0] ?? json?.detail ?? `Request failed (${resp.status})`;
    throw new PanelHttpError(resp.status, String(msg));
  }
  return (json?.data ?? null) as T;
}

// ---------------------------------------------------------------- types
export interface Overview {
  anonymous: { total: number; last_7_days: number; latest: string | null };
  notepad: { total: number; locked: number };
  qchat: { chats: number };
  stocks: { runs: number };
  access: { users: number; active: number; blocked: number; apps: { id: string; label: string; users: number }[] };
  ai: { providers: { id: string; label: string; ready: boolean }[] };
}

export interface AnonymousMessage {
  id: number;
  message: string;
  location: string | null;
  cordinates: string | null;
  time: string;
  ip: string | null;
  isp: string | null;
  visitor_id: string | null;
  user_agent: string | null;
  client_info: Record<string, unknown> | null;
  network_info: Record<string, unknown> | null;
}

/** A "Get in Touch" submission from the home page. */
export interface ContactMessage {
  id: number;
  name: string;
  email: string;
  message: string;
  time: string;
  ip: string;
}

export interface NotepadRow {
  id: number;
  code: string | null;
  box_hash: string;
  locked: boolean;
  blocked: boolean;
  version: number;
  size: number;
  empty: boolean;
  failed_attempts: number;
  locked_until: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export type Expiry = { mode: "never" } | { mode: "minutes"; minutes: number } | { mode: "at"; at: string };

export type StocksMarket = "US" | "CA" | "IN";

export type AccessAppId = "stocks" | "factcheck" | "examprep" | "finance" | "file-analyser" | "resolver" | "india";

/** Someone who signed in with Google (or was added by email first). Admin panel -> Access. */
export interface AccessUser {
  id: number;
  email: string;
  name: string;
  picture: string;
  google_linked: boolean;          // false = added by email, has not signed in yet
  apps: AccessAppId[];
  daily_minutes: number | null;    // null = unlimited
  usage: { limit_minutes: number | null; used_minutes: number; remaining_minutes: number | null; limit_reached: boolean; resets_at: string };
  app_usage: Partial<Record<AccessAppId, AccessUser["usage"]>>;  // apps with a daily limit of their own
  note: string;
  /** Every app: given or not, and when that app's access ends (null = never). */
  app_access: { id: AccessAppId; label: string; enabled: boolean; expires_at: string | null; expired: boolean }[];
  blocked: boolean;                // shut out of every app
  status: "active" | "blocked";
  stocks: { is_owner: boolean; email_markets: StocksMarket[] } | null;  // the Stocks profile, once made
  created_at: string | null;
  last_login_at: string | null;
  login_count: number;
}

export interface AccessUsers {
  /** own_minutes: default daily minutes of an app with its own limit; null = it shares the common one */
  apps: { id: AccessAppId; label: string; path: string; own_minutes: number | null }[];
  default_daily_minutes: number;
  users: AccessUser[];
}

export type AccessUserUpdate = Partial<{
  apps: AccessAppId[];
  daily_minutes: number | null;
  app_minutes: Partial<Record<AccessAppId, number | null>>;
  note: string;
  blocked: boolean;
  /** Only the apps given change. */
  app_expiry: Partial<Record<AccessAppId, Expiry>>;
  stocks: { is_owner?: boolean; email_markets?: StocksMarket[] };
  reset_usage: boolean;
  sign_out: boolean;
}>;

export interface LoginBlock {
  id: number;
  ip: string;
  failures: number;
  blocked: boolean;
  blocked_at: string | null;
  first_failed_at: string | null;
  last_failed_at: string | null;
  last_username: string;
}

export interface LoginBlocks {
  rules: { max_failed_attempts: number; block_minutes: number; client_ip_header: string };
  ips: LoginBlock[];
}

/** Lookup of an IP (ip-api.com, cached a week on the server). */
export interface IPIntel {
  data: Partial<{
    country: string; country_code: string; continent: string; region: string; region_code: string;
    city: string; district: string; zip: string; lat: number; lon: number; timezone: string;
    utc_offset_seconds: number; currency: string; isp: string; org: string; as: string; as_name: string;
    reverse_dns: string; mobile: boolean; proxy: boolean; hosting: boolean;
  }>;
  error: string;
  fetched_at: string | null;
}

/** Admin panel -> Tracking. kind "ip" = requests without the visitor cookie, grouped by address. */
export interface Visitor {
  id: number;
  kind: "browser" | "ip";
  alias: string;
  ignored: boolean;
  ip: string;
  intel: IPIntel | null;
  device: {
    browser: string; browser_version: string; os: string; os_version: string; type: string;
    make: string; model: string;
    model_is_guess: boolean; // iPhones: candidates by screen size
  };
  visits: number;
  page_views: number;
  failed_attempts: number;
  last_path: string;
  first_seen: string;
  last_seen: string;
}

export interface VisitorEvent {
  id: number;
  kind: "page" | "attempt";
  path: string;
  referrer: string;
  area: string;
  outcome: string;
  detail: string;
  ip: string;
  count: number;
  at: string;
  last_at: string;
}

export type RelatedVisitor = Visitor & { reasons: ("fingerprint" | "ip")[] };

export interface VisitorDetail extends Visitor {
  user_agent: string;
  client_info: Record<string, string>;
  fingerprint: string;
  ips: { ip: string; count: number; first_at: string; last_at: string; intel: IPIntel | null }[];
  events: VisitorEvent[];
  related: RelatedVisitor[];
}

export interface BlockedIP extends LoginBlock {
  intel: IPIntel | null;
  attempts: number;
  usernames: string[];
  anonymous_messages: number;
}

export interface BlockedIPDetail extends LoginBlock {
  intel: IPIntel | null;
  attempts: {
    total: number;
    wrong_password: number;
    while_blocked: number;
    first_at: string | null;
    last_at: string | null;
    usernames: { username: string; count: number; last_at: string | null }[];
    user_agents: { user_agent: string; count: number; last_at: string | null }[];
    recent: { at: string | null; outcome: "wrong_password" | "blocked"; username: string; user_agent: string; headers: Record<string, string> }[];
  };
  anonymous_messages: AnonymousMessage[];
}

/** Someone allowed to use /ai: their page is /ai/<username>/<chat>, unlocked with their own code. */
export interface AIUser {
  id: number;
  username: string;
  code: string | null; // null = can't be decrypted (SECRET_KEY changed): set a new one
  note: string;
  is_active: boolean;
  conversations: number;
  created_at: string | null;
  last_used_at: string | null;
}

// ---------------------------------------------------------------- calls
export const panelApi = {
  login: (password: string) =>
    panelRequest<{ token: string; expires_at: string }>("POST", "login/", "", { password }),
  session: (t: string) => panelRequest<{ ok: boolean }>("GET", "session/", t),
  overview: (t: string) => panelRequest<Overview>("GET", "overview/", t),

  anonymous: (t: string) => panelRequest<AnonymousMessage[]>("GET", "anonymous/", t),
  deleteAnonymous: (t: string, id: number) => panelRequest<{ deleted: number }>("DELETE", `anonymous/${id}/`, t),
  deleteAnonymousMany: (t: string, ids: number[]) =>
    panelRequest<{ deleted: number }>("POST", "anonymous/delete/", t, { ids }),

  contactMessages: (t: string) => panelRequest<ContactMessage[]>("GET", "contact/", t),
  deleteContact: (t: string, id: number) => panelRequest<{ deleted: number }>("DELETE", `contact/${id}/`, t),
  deleteContactMany: (t: string, ids: number[]) =>
    panelRequest<{ deleted: number }>("POST", "contact/delete/", t, { ids }),

  notepads: (t: string) => panelRequest<NotepadRow[]>("GET", "textbox/", t),
  deleteNotepad: (t: string, id: number) => panelRequest<null>("DELETE", `textbox/${id}/`, t),
  removeNotepadPin: (t: string, id: number) => panelRequest<null>("POST", `textbox/${id}/remove-pin/`, t),

  accessUsers: (t: string) => panelRequest<AccessUsers>("GET", "access/users/", t),
  createAccessUser: (t: string, body: { email: string } & AccessUserUpdate) =>
    panelRequest<AccessUser>("POST", "access/users/", t, body),
  updateAccessUser: (t: string, id: number, body: AccessUserUpdate) =>
    panelRequest<AccessUser>("PATCH", `access/users/${id}/`, t, body),
  deleteAccessUser: (t: string, id: number) => panelRequest<null>("DELETE", `access/users/${id}/`, t),
  stocksLoginBlocks: (t: string) => panelRequest<LoginBlocks>("GET", "stocks/login-blocks/", t),
  unblockStocksLogin: (t: string, id: number) => panelRequest<null>("DELETE", `stocks/login-blocks/${id}/`, t),
  blockedIPs: (t: string) =>
    panelRequest<{ rules: LoginBlocks["rules"]; ips: BlockedIP[] }>("GET", "security/blocked-ips/", t),
  blockedIP: (t: string, id: number) => panelRequest<BlockedIPDetail>("GET", `security/blocked-ips/${id}/`, t),
  refreshBlockedIP: (t: string, id: number) => panelRequest<IPIntel>("POST", `security/blocked-ips/${id}/refresh/`, t),

  visitors: (t: string) => panelRequest<{ total: number; visitors: Visitor[] }>("GET", "tracking/visitors/", t),
  visitor: (t: string, id: number) => panelRequest<VisitorDetail>("GET", `tracking/visitors/${id}/`, t),
  updateVisitor: (t: string, id: number, body: { alias?: string; ignored?: boolean }) =>
    panelRequest<{ id: number; alias: string; ignored: boolean }>("PATCH", `tracking/visitors/${id}/`, t, body),
  deleteVisitor: (t: string, id: number) => panelRequest<null>("DELETE", `tracking/visitors/${id}/`, t),
  mergeVisitor: (t: string, id: number, source: number) =>
    panelRequest<{ id: number }>("POST", `tracking/visitors/${id}/merge/`, t, { source }),

  aiUsers: (t: string) => panelRequest<{ users: AIUser[]; unassigned_conversations: number }>("GET", "ai/users/", t),
  createAIUser: (t: string, body: { username: string; code?: string; note?: string }) =>
    panelRequest<AIUser>("POST", "ai/users/", t, body),
  updateAIUser: (t: string, id: number, body: Partial<{ code: string; note: string; is_active: boolean; sign_out: boolean }>) =>
    panelRequest<AIUser>("PATCH", `ai/users/${id}/`, t, body),
  deleteAIUser: (t: string, id: number) => panelRequest<null>("DELETE", `ai/users/${id}/`, t),
  claimUnassignedAI: (t: string, id: number) =>
    panelRequest<{ moved: number }>("POST", `ai/users/${id}/claim-unassigned/`, t),
};

// ---------------------------------------------------------------- formatting
export function fmtDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

export function relative(iso: string | null | undefined): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "";
  const diff = (t - Date.now()) / 1000;
  const abs = Math.abs(diff);
  const units: [number, Intl.RelativeTimeFormatUnit][] = [
    [31536000, "year"], [2592000, "month"], [86400, "day"], [3600, "hour"], [60, "minute"],
  ];
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  for (const [secs, unit] of units) if (abs >= secs) return rtf.format(Math.round(diff / secs), unit);
  return rtf.format(Math.round(diff), "second");
}

export function bytes(n: number) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
