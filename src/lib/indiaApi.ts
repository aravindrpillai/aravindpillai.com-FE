/**
 * Client for the backend `india` app (arp/india/...): state rankings for /india/state/performance.
 * The token is the free 5-minute pass (playgroundApi accessApi.trial("india")) or, after that, the shared Google session.
 */
import { parse, PlaygroundHttpError } from "./playgroundApi";

const BASE: string = import.meta.env.VITE_API_BASE_URL;

export interface IndiaIndex { key: string; name: string; measure: string; best: "high" | "low"; about: string; source: string }
export interface IndiaCategory { id: string; name: string; indexes: IndiaIndex[] }
export interface IndiaCatalog {
  default_state: string;
  max_states: number;
  free_minutes: number; // before sign-in
  account_minutes: number; // a day after sign-in, unless the admin set another limit for the person
  states: { id: string; name: string; union_territory: boolean }[];
  categories: IndiaCategory[];
}
export interface Score {
  rank: number | null; // 1 = best
  out_of: number | null;
  value: string;
  period: string;
  source: string;
  url: string;
  /** derived = ranked; partial / group = no rank: too few states have a figure / the source only names groups */
  basis: "derived" | "partial" | "group" | "";
}
export interface StateResult {
  id: string;
  name: string;
  scores: Record<string, Score>; // by index key
}
export interface Performance {
  states: StateResult[];
  status: Record<string, "ready" | "loading" | "failed">; // by index key: one lookup covers all states
  loading: boolean;
}

export interface HistoryPoint { year: number; number: number | null; text: string; source: string; url: string }
export interface History {
  index: string;
  states: { id: string; name: string; status: "ready" | "loading" | "failed"; points: HistoryPoint[] }[];
  loading: boolean;
}

async function request<T>(path: string, token = "", body?: unknown): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(`${BASE}india/${path}`, {
      method: body ? "POST" : "GET",
      headers: { ...(token && { token }), ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new PlaygroundHttpError(0, "Could not reach the server.");
  }
  return parse<T>(resp);
}

export const indiaApi = {
  catalog: () => request<IndiaCatalog>("state/indexes/"),
  performance: (token: string, states: string[]) => request<Performance>(`state/performance/?states=${states.join(",")}`, token),
  /** Past figures of one index. Looked up once per state, then kept by the backend for good. */
  history: (token: string, index: string, states: string[]) =>
    request<History>(`state/history/?index=${index}&states=${states.join(",")}`, token),
  /** Failed lookups are tried again now: all rankings of these states, or the history of one index. */
  retry: <T extends Performance | History>(token: string, states: string[], index?: string) =>
    request<T>("state/retry/", token, { states: states.join(","), index }),
};

/** 0 (best) .. 4 (worst), or null without a rank. */
export function band(s?: Score): number | null {
  if (!s?.rank || !s.out_of || s.out_of < 2) return null;
  return Math.min(4, Math.floor(((s.rank - 1) / (s.out_of - 1)) * 5));
}
