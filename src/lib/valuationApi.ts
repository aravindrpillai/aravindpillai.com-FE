/**
 * Client for the intrinsic value analysis (backend stocks/valuation/, arp/stocks/valuation/...).
 * Same `token` sign-in as the rest of /stocks. Every number comes from the backend engine; the UI only formats it
 * (the one exception: the entry price for a margin of safety typed in the page, = intrinsic value × (1 − MoS)).
 */
import { StocksHttpError, notifyAccessEnded, request, type Market } from "./stocksApi";

const BASE: string = import.meta.env.VITE_API_BASE_URL;

export type ScenarioId = "bear" | "base" | "bull";
export type ClassId = "significantly_undervalued" | "undervalued" | "fairly_valued" | "overvalued" | "significantly_overvalued" | "unknown";
export type Source = "reported" | "estimate" | "assumption" | "derived";

export interface Assumptions {
  revenue_growth: number; earnings_growth: number; dividend_growth: number; fcf_margin: number; roe: number;
  wacc: number; cost_of_equity: number; terminal_growth: number; multiple_adjustment: number; years: number;
}
export type AssumptionKey = keyof Assumptions;
export interface Overrides { scenarios?: Partial<Record<ScenarioId, Partial<Assumptions>>>; margin_of_safety?: number }

export interface MethodInput { name: string; value: number | null; unit: "money" | "pct" | "x" | "shares" | "num" | "years"; source: Source; note: string }
export interface MethodResult {
  id: string; label: string; applicable: boolean; value: number | null; reason: string; inputs: MethodInput[]; steps: string[];
  projection: Record<string, number>[]; reliability: number; notes: string[]; components: Record<string, unknown>[];
  terminal_share: number | null;
}
export interface MethodRow {
  id: string; label: string; description: string; formula: string; status: "used" | "reference" | "excluded";
  weight: number; base_weight: number; reliability: number; outlier: boolean; explanation: string;
  values: Record<ScenarioId, number | null>; upside: Record<ScenarioId, number | null>; base: MethodResult;
  scenario_detail: Record<"bear" | "bull", { steps: string[]; projection: Record<string, number>[]; applicable: boolean; reason: string }>;
}

export interface YearRow {
  year: string; fiscal_year_end: string; revenue: number | null; revenue_growth: number | null; gross_margin: number | null;
  operating_margin: number | null; net_margin: number | null; net_income: number | null; eps: number | null; eps_growth: number | null;
  operating_cash_flow: number | null; capex: number | null; free_cash_flow: number | null; fcf_margin: number | null; fcf_per_share: number | null; sbc: number | null;
  total_assets: number | null; total_liabilities: number | null; equity: number | null; total_debt: number | null; cash: number | null;
  net_debt: number | null; debt_to_equity: number | null; roe: number | null; roic: number | null; dps: number | null;
  payout_ratio: number | null; shares: number | null; share_change: number | null; bvps: number | null; year_end_price: number | null;
  pe: number | null; pb: number | null; ps: number | null; ev_ebitda: number | null; dividend_yield: number | null; fcf_yield: number | null;
  interest_coverage: number | null; current_ratio: number | null;
}
export interface Point { point: string; evidence: string }
export interface Narrative {
  headline: string; summary: string; valuation_view: string; key_value_drivers: Point[]; strengths: Point[]; weaknesses: Point[];
  growth_opportunities: Point[]; company_risks: Point[]; industry_risks: Point[]; macro_risks: Point[]; competitive_position: string;
  valuation_sustainability: string; price_gap_reasons: Point[]; invalidation_factors: Point[]; data_caveats: string[];
}
export interface NarrativeState {
  status: "done" | "running" | "failed"; provider?: "claude" | "openai" | "rules"; model?: string; generated_at?: string;
  note?: string; error?: string; stale?: boolean; report?: Narrative;
}

export interface Confidence { score: number; label: "High" | "Medium" | "Low"; criteria: { name: string; score: number; max: number; detail: string }[]; model_dispersion: number | null }

export interface ValuationResult {
  engine_version: number;
  company: { symbol: string; name: string; market: Market; exchange: string; exchange_code: string; sector: string; industry: string;
    currency: string; financial_currency: string; summary: string; website: string; country: string; employees: number | null;
    type: string; type_label: string; type_reasons: string[] };
  summary: {
    price: number; price_as_of: string | null; currency: string; intrinsic_value: number | null; bear: number | null; base: number | null;
    bull: number | null; upside_pct: number | null; margin_of_safety_pct: number | null; margin_of_safety_setting: number;
    entry_price: number | null; classification: { id: ClassId; label: string; tone: string; thresholds: Record<string, number> };
    confidence: Confidence; methods_used: number;
  };
  cost_of_capital: { risk_free: number; risk_free_source: string; equity_risk_premium: number; beta_raw: number | null; beta: number;
    cost_of_equity: number; cost_of_debt: number; tax_rate: number; weight_equity: number; weight_debt: number; wacc: number; steps: string[] };
  assumptions: { scenarios: Record<ScenarioId, Assumptions>; defaults: Record<ScenarioId, Assumptions>; rationale: Record<string, string>;
    descriptions: Record<ScenarioId, string>; changed: Partial<Record<ScenarioId, string[]>>; warnings: string[];
    fields: Record<AssumptionKey, { label: string; unit: string; min: number; max: number }>; weights_note: string };
  methods: MethodRow[];
  projections: { available: boolean; reason?: string; method?: string; metric?: string; value_key?: string; per_share?: boolean;
    scenarios?: Record<ScenarioId, Record<string, number>[]> };
  sensitivity: { discount_steps: number[]; growth_steps: number[]; wacc: number[]; cost_of_equity: number[]; revenue_growth: number[];
    earnings_growth: number[]; grid: { value: number | null; upside: number | null }[][]; price: number; note: string };
  history: { available: boolean; reason?: string; note?: string; rows: { year: string; fiscal_year_end: string; price: number; graham: number | null; dcf: number | null }[] };
  fundamentals: {
    years: YearRow[]; latest: Record<string, number | string | null>;
    growth: Record<string, number | null>; averages: Record<string, number | null>; stability: Record<string, number | null>;
    valuation_now: Record<string, number | null>;
    valuation_history: Record<string, { median: number | null; min: number | null; max: number | null; n: number; now: number | null }>;
    dividends: { by_year: { year: string; dps: number }[]; consecutive_increases: number; cagr: number | null; payer: boolean; paid_years: number; years_checked: number; cuts: number };
    peers: { basis: string; industry: string; count: number; rows: Record<string, number | string | null>[]; medians: Record<string, number | null>; company: Record<string, number | null> };
    estimates: Record<string, number | string | null>;
    moat: { score: number | null; label: string | null; indicators: { name: string; passed: boolean; detail: string }[]; note: string };
    flags: { strengths: string[]; weaknesses: string[] };
    risks: { company: string[]; industry: string[]; macro: string[] };
  };
  charts: { price_history: { t: string; close: number }[]; dividends: { year: string; dps: number }[] };
  data: { provider: string; fetched_at: string; statements_as_of: string; ttm_period_end: string | null; price_as_of: string | null;
    sources: { name: string; url: string; used_for: string }[]; warnings: string[]; fx: { pair: string; rate: number; as_of: string } | null;
    splits: { date: string; ratio: number }[]; estimates: Record<string, number | string | null>; quote_metrics: Record<string, number | null>;
    snapshot_meta: Record<string, number | null> };
  disclaimer: string;
}

export interface StageRow { id: string; label: string; status: "pending" | "running" | "done" | "failed"; started_at: string | null; finished_at: string | null; detail: string }

export interface AnalysisSummary {
  id: number; symbol: string; market: Market; name: string; exchange: string; sector: string; industry: string; currency: string;
  status: "queued" | "running" | "completed" | "failed"; stage: string; progress: number; error: string; price: number | null;
  intrinsic_value: number | null; bear_value: number | null; bull_value: number | null; upside_pct: number | null;
  classification: ClassId | ""; confidence: number | null; customised: boolean; notes: string; created_at: string;
  finished_at: string | null; data_fetched_at: string | null;
}
export interface AnalysisDetail extends AnalysisSummary {
  stages: StageRow[]; assumptions: Overrides; result: ValuationResult | null; narrative: NarrativeState | null;
}
export interface CompareRow extends AnalysisSummary {
  company_type: string; margin_of_safety_pct: number | null; entry_price: number | null;
  methods: { id: string; label: string; value: number | null; weight: number }[]; metrics: Record<string, number | null>;
}
export interface Profile { symbol: string; name: string; exchange: string; exchange_code: string; sector: string; industry: string;
  currency: string; financial_currency: string; price: number | null; price_as_of: string | null; quote_type: string; market: Market }

export const isRunning = (a?: { status: string } | null) => a?.status === "queued" || a?.status === "running";

export const valuationApi = {
  list: (token: string) => request<AnalysisSummary[]>("GET", "stocks/valuation/", token),
  start: (token: string, body: { symbol: string; market: Market; refresh?: boolean; assumptions?: Overrides }) =>
    request<AnalysisDetail>("POST", "stocks/valuation/", token, body),
  get: (token: string, id: number) => request<AnalysisDetail>("GET", `stocks/valuation/${id}/`, token),
  profile: (token: string, symbol: string, market: Market) =>
    request<Profile>("GET", `stocks/valuation/profile/?symbol=${encodeURIComponent(symbol)}&market=${market}`, token),
  compare: (token: string, ids: number[]) => request<CompareRow[]>("GET", `stocks/valuation/compare/?ids=${ids.join(",")}`, token),
  remove: (token: string, id: number) => request<null>("DELETE", `stocks/valuation/${id}/`, token),
  notes: (token: string, id: number, notes: string) => request<AnalysisSummary>("PATCH", `stocks/valuation/${id}/`, token, { notes }),
  recalculate: (token: string, id: number, assumptions: Overrides, save: boolean) =>
    request<{ result: ValuationResult; saved: boolean; analysis: AnalysisSummary; narrative: NarrativeState | null }>(
      "POST", `stocks/valuation/${id}/recalculate/`, token, { assumptions, save }),
  narrative: (token: string, id: number) => request<AnalysisDetail>("POST", `stocks/valuation/${id}/narrative/`, token),
  refresh: (token: string, id: number) => request<AnalysisDetail>("POST", `stocks/valuation/${id}/refresh/`, token),
  /** Downloads the PDF (needs the token header, so not a plain link). */
  async pdf(token: string, id: number, filename: string) {
    const resp = await fetch(`${BASE}stocks/valuation/${id}/pdf/`, { headers: { token } });
    if (resp.status === 401) notifyAccessEnded();
    if (!resp.ok) {
      const j = await resp.json().catch(() => null);
      throw new StocksHttpError(resp.status, j?.messages?.[0] || `PDF failed (${resp.status})`);
    }
    const url = URL.createObjectURL(await resp.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  },
};
