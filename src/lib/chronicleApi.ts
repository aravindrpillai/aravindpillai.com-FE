/**
 * Client for the backend `chronicle` app (arp/chronicle/...).
 *
 * Search, events, items and entities are public. Uploading, the inbox, review and costs ("owner" tools) need
 * either the ADMIN PANEL login (the session token /admin stores in sessionStorage) or the shared Google sign-in
 * of someone with Fact Check access (lib/accessApi; within their daily minutes). The token goes in the `token`
 * header. When it is present, search also shows drafts and private items.
 */
import { hasApp, readAccessToken } from "@/lib/accessApi";
import { readPanelToken } from "@/lib/panelApi";

/** The owner token: the admin panel session first, else the shared Google session with Fact Check. */
export function chronicleOwnerToken(): string {
  return readPanelToken() || (hasApp("factcheck") ? readAccessToken() : "");
}

export function isChronicleOwner(): boolean {
  return !!chronicleOwnerToken();
}

const BASE: string = import.meta.env.VITE_API_BASE_URL; // e.g. http://localhost:8000/arp/

export class ChronicleHttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

// ---------------------------------------------------------------- types
export type Verdict =
  | "pending" | "supported" | "mostly_supported" | "misleading" | "disputed" | "false" | "unverifiable" | "opinion";
export type ItemKind = "text" | "url" | "image" | "pdf" | "document" | "video" | "audio";
export type ItemStatus = "queued" | "processing" | "ready" | "failed" | "duplicate";
export type EventStatus = "draft" | "published" | "hidden";

export interface SourceRef {
  id: number;
  url: string;
  title: string;
  publisher: string;
  domain: string;
  tier: string;
  published: string;
}

export interface Evidence {
  stance: "supports" | "refutes" | "context";
  passage: string;
  source: SourceRef;
}

export interface Claim {
  id: number;
  text: string;
  quote: string;
  verdict: Verdict;
  confidence: number;
  explanation: string;
  correction: string;
  sensitive: boolean;
  needs_review: boolean;
  reviewed: boolean;
  judges: { provider: string; model: string; verdict: string; confidence: number }[];
  checked_at: string | null;
  reused: boolean;
  item_id: string | null;
  evidence?: Evidence[];
}

export interface ItemCard {
  id: string;
  kind: ItemKind;
  title: string;
  summary: string;
  category: string;
  topics: string[];
  content_date: string | null;
  content_date_text: string;
  source_url: string;
  publisher: string;
  created_at: string | null;
  status: ItemStatus;
  snippet: string;
  thumb: string;
  // owner only
  stage?: string;
  progress?: number;
  error?: string;
  is_public?: boolean;
  cost_usd?: number;
  original_name?: string;
  size?: number;
  duplicate_of?: string | null;
}

export interface TagRef {
  id: number;
  name: string;
  kind: string;
  description: string;
  match: boolean; // the search named it
  count: number;
}

/** Tags by type; each one is a page of its own (/chronicle/entity/<id>). */
export type Tags = Record<"people" | "places" | "organisations" | "communities" | "other", TagRef[]>;

export interface ActivityStep {
  key: string;
  label: string;
  state: "done" | "active" | "failed" | "skipped" | "waiting";
}

/** A background job. The fields after `interrupted` are for owners only. */
export interface ActivityJob {
  id: number;
  kind: "ingest" | "dossier" | "research" | "recheck";
  status: "queued" | "running" | "done" | "failed";
  stage: string;
  progress: number;
  steps: ActivityStep[];
  starts_in: number; // seconds
  waiting_for: number; // seconds
  ahead: number;
  interrupted: boolean;
  title?: string;
  item_id?: string | null;
  event_slug?: string | null;
  attempts?: number;
  error?: string;
  log?: { t: string; msg: string; level: "info" | "warn" | "error" }[];
  heartbeat_ago?: number | null;
  finished_at?: string | null;
}

export interface Activity {
  active: boolean;
  jobs: ActivityJob[];
}

export type Suggestion =
  | { type: "event"; slug: string; title: string; date_text: string }
  | { type: "entity"; id: number; title: string; kind: string; date_text: string };

export interface ItemDetail extends ItemCard {
  key_points: string[];
  framing: { tone?: string; one_sided?: boolean; missing_context?: string[]; loaded_terms?: string[] };
  language: string;
  note: string;
  events: { slug: string; title: string; relation: string; status: EventStatus }[];
  entities: { id: number; name: string; kind: string; role: string }[];
  claims: Claim[];
  processed_at: string | null;
  media_url?: string;
  keyframes?: string;
  text?: string;
  original_text?: string;
}

export interface EventCard {
  slug: string;
  title: string;
  one_line: string;
  category: string;
  date_text: string;
  start_date: string | null;
  location: string;
  status: EventStatus;
  item_count: number;
  review_needed: boolean;
  stale: boolean;
  updated_at: string | null;
  score?: number;
}

export interface DossierSource {
  ref: string; // "S3"
  kind: "item" | "web";
  id: string | number;
  title: string;
  url: string;
  publisher: string;
  tier: string;
  date: string;
}

type Sourced = { sources: string[] };

export interface Dossier {
  title?: string;
  one_line?: string;
  aliases?: string[];
  summary?: string;
  background?: string;
  timeline?: ({ date: string; event: string } & Sourced)[];
  people?: ({ name: string; kind: string; role: string; status: string; detail: string } & Sourced)[];
  affected?: ({ group: string; impact: string; figures: string } & Sourced)[];
  legal?: ({ date: string; body: string; proceeding: string; outcome: string } & Sourced)[];
  perspectives?: ({ holder: string; position: string } & Sourced)[];
  consequences?: ({ text: string } & Sourced)[];
  disputed_points?: ({ point: string; positions: string } & Sourced)[];
  related_events?: { title: string; relation: string; note: string; slug?: string }[];
  open_questions?: string[];
  confidence_note?: string;
  sources?: DossierSource[];
  claim_verdicts?: Record<string, number>;
  audit?: { score?: number; severe?: boolean; issues?: AuditIssue[]; provider?: string; model?: string; same_provider?: boolean };
  revised_after_audit?: boolean;
  written_by?: { provider: string; model: string };
  built_at?: string;
}

export interface AuditIssue {
  field: string;
  problem: string;
  excerpt: string;
  suggestion: string;
}

export interface EventPerson {
  entity_id: number;
  name: string;
  kind: string;
  wikidata_id: string | null;
  role: string;
  status: string;
  detail: string;
  sources: string[];
}

export interface EventDetail extends EventCard {
  aliases: string[];
  end_date: string | null;
  dossier: Dossier;
  dossier_version: number;
  dossier_built_at: string | null;
  people: EventPerson[];
  tags: Tags;
  items: (ItemCard & { relation: string; confidence: number })[];
  claims: Claim[];
  links: { slug: string; title: string; relation: string; direction: "in" | "out"; note: string }[];
  review_notes?: AuditIssue[];
}

export interface Answer {
  answer: string;
  confidence: "high" | "medium" | "low";
  followups: string[];
  refs: { n: number; kind: "event" | "item"; slug?: string; id?: string; title: string }[];
  model: string;
  cached: boolean;
}

export interface SearchResult {
  query: string;
  top_event: EventDetail | null;
  events: EventCard[];
  items: ItemCard[];
  tags: Tags;
  topics: string[];
  claims: Claim[];
  answer: Answer | null;
  answer_status: "ok" | "skipped" | "unavailable" | "rate_limited" | "no_results";
}

export interface EntityDetail {
  id: number;
  name: string;
  kind: string;
  description: string;
  wikidata_id: string | null;
  aliases: string[];
  events: (EventCard & { role: string; status: string; detail: string })[];
  mentioned_in: EventCard[];
  tags: Tags;
  items: ItemCard[];
}

export interface Stats {
  events: number;
  items: number;
  claims_checked: number;
  recent_events: EventCard[];
}

export interface Inbox {
  items: ItemCard[];
  total: number;
  page: number;
  pages: number;
  counts: Partial<Record<ItemStatus, number>>;
}

export interface ReviewQueue {
  events: (EventCard & { review_notes: AuditIssue[]; has_dossier: boolean })[];
  claims: Claim[];
}

export interface SystemStatus {
  s3: boolean;
  ollama: boolean;
  embeddings: { model: string; available: boolean };
  pgvector: boolean;
  tasks: Record<string, string | null>;
  search: { tavily: boolean; brave: boolean; google_factcheck: boolean; claude_web: boolean };
  executor: string;
  queue: Record<string, number>;
  failed_jobs: { id: number; kind: string; error: string; item: string | null; event: string | null }[];
  cost_30d: number;
  cost_by_task: { task: string; cost: number; n: number }[];
  cost_by_model: { provider: string; model: string; cost: number; n: number; tin: number; tout: number; cached: number }[];
}

// ---------------------------------------------------------------- transport
async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${BASE}chronicle/${path}`, {
      method,
      headers: { "Content-Type": "application/json", token: chronicleOwnerToken() },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ChronicleHttpError(0, "Could not reach the server.");
  }
  const json = await resp.json().catch(() => null);
  if (!resp.ok) {
    const msg = json?.messages?.[0] ?? json?.detail ?? `Request failed (${resp.status})`;
    throw new ChronicleHttpError(resp.status, String(msg));
  }
  return (json?.data ?? null) as T;
}

function upload<T>(path: string, form: FormData, onProgress?: (pct: number) => void): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${BASE}chronicle/${path}`);
    xhr.setRequestHeader("token", chronicleOwnerToken());
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let json: { data?: T; messages?: string[]; detail?: string } | null = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        /* non-JSON error page (e.g. nginx 413) */
      }
      if (xhr.status >= 200 && xhr.status < 300) resolve((json?.data ?? null) as T);
      else {
        const msg =
          json?.messages?.[0] ?? json?.detail ?? (xhr.status === 413 ? "File too large for the server" : `Upload failed (${xhr.status})`);
        reject(new ChronicleHttpError(xhr.status, String(msg)));
      }
    };
    xhr.onerror = () => reject(new ChronicleHttpError(0, "Upload failed: could not reach the server."));
    xhr.send(form);
  });
}

const qs = (params: Record<string, string | number | undefined>) =>
  Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== "")
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join("&");

// ---------------------------------------------------------------- public
export const chronicleApi = {
  search: (q: string, answer = true) => request<SearchResult>("GET", `search/?${qs({ q, answer: answer ? 1 : 0 })}`),
  suggest: (q: string) => request<Suggestion[]>("GET", `suggest/?${qs({ q })}`),
  stats: () => request<Stats>("GET", "stats/"),
  event: (slug: string) => request<EventDetail>("GET", `events/${encodeURIComponent(slug)}/`),
  eventActivity: (slug: string) => request<Activity>("GET", `events/${encodeURIComponent(slug)}/activity/`),
  item: (id: string) => request<ItemDetail>("GET", `items/${id}/`),
  entity: (id: number | string) => request<EntityDetail>("GET", `entities/${id}/`),

  // ---------------------------------------------------------------- owner (admin panel login or Google + Fact Check)
  addItems: (
    input: { files: File[]; text: string; urls: string; note: string; isPublic: boolean },
    onProgress?: (pct: number) => void,
  ) => {
    const form = new FormData();
    input.files.forEach((f) => form.append("files", f));
    form.append("text", input.text);
    form.append("urls", input.urls);
    form.append("note", input.note);
    form.append("is_public", input.isPublic ? "true" : "false");
    return upload<{ created: ItemCard[]; duplicates: ItemCard[] }>("items/", form, onProgress);
  },
  inbox: (params: { status?: string; q?: string; page?: number }) => request<Inbox>("GET", `inbox/?${qs(params)}`),
  updateItem: (id: string, body: Partial<{ title: string; note: string; is_public: boolean }>) =>
    request<ItemCard>("PATCH", `items/${id}/`, body),
  deleteItem: (id: string) => request<{ deleted: string }>("DELETE", `items/${id}/`),
  retryItem: (id: string, full = false) => request<{ queued: string }>("POST", `items/${id}/retry/`, { full }),
  itemActivity: (id: string) => request<Activity>("GET", `items/${id}/activity/`),
  /** A topic becomes an event; a link is added to the archive as an item. */
  research: (topic: string) =>
    request<({ kind: "event" } & EventCard) | { kind: "item"; id: string }>("POST", "research/", { topic }),
  updateEvent: (slug: string, body: Partial<{ status: EventStatus; title: string; aliases: string[] }>) =>
    request<EventCard>("PATCH", `events/${encodeURIComponent(slug)}/`, body),
  rebuildEvent: (slug: string) => request<{ queued: string }>("POST", `events/${encodeURIComponent(slug)}/rebuild/`),
  deleteEvent: (slug: string) => request<{ deleted: string }>("DELETE", `events/${encodeURIComponent(slug)}/`),
  review: () => request<ReviewQueue>("GET", "review/"),
  reviewClaim: (id: number, body: Partial<{ verdict: Verdict; explanation: string; reviewed: boolean }>) =>
    request<Claim>("PATCH", `claims/${id}/`, body),
  status: () => request<SystemStatus>("GET", "status/"),
};
