/**
 * One intrinsic value analysis: summary dashboard, charts, scenario editor, model-by-model workings,
 * fundamentals, the AI interpretation and the data/method transparency section.
 * Every figure is the backend engine's; this file only formats it.
 */
import { useState, type ReactNode } from "react";
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, Check, ChevronDown, ChevronRight, ExternalLink, Info, Loader2, Minus,
  RefreshCw, Sparkles, X,
} from "lucide-react";
import type {
  AnalysisDetail, ClassId, MethodInput, MethodRow, NarrativeState, Overrides, Point, ScenarioId, Source, ValuationResult, YearRow,
} from "@/lib/valuationApi";
import { money, num, pct, signCls, when } from "../format";
import { Card, CardHead, Kpi, Meter, Pill, ScoreRing, Segmented, cx } from "../ui";
import ScenarioEditor from "./ScenarioEditor";
import {
  HistoricalValueChart, MethodsChart, PriceHistoryChart, PriceVsValueChart, ProjectionChart, SensitivityHeatmap, TrendsChart,
  ValuationRange, compact,
} from "./ValuationCharts";

// ---------------------------------------------------------------- formatting helpers
/** fraction -> "12.3%" */
export const fp = (v: number | null | undefined, d = 1) =>
  v === null || v === undefined || Number.isNaN(v) ? "—" : `${(v * 100).toFixed(d)}%`;
const mult = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? "—" : `${v.toFixed(1)}×`);

export const CLASS_STYLE: Record<ClassId, { cls: string; icon: ReactNode }> = {
  significantly_undervalued: { cls: "bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950", icon: <ArrowUpRight className="h-3.5 w-3.5" /> },
  undervalued: { cls: "bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/30 dark:bg-emerald-950/40 dark:text-emerald-300", icon: <ArrowUpRight className="h-3.5 w-3.5" /> },
  fairly_valued: { cls: "bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-400/30 dark:bg-slate-800 dark:text-slate-200", icon: <Minus className="h-3.5 w-3.5" /> },
  overvalued: { cls: "bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/30 dark:bg-red-950/40 dark:text-red-300", icon: <ArrowDownRight className="h-3.5 w-3.5" /> },
  significantly_overvalued: { cls: "bg-red-600 text-white dark:bg-red-500 dark:text-red-950", icon: <ArrowDownRight className="h-3.5 w-3.5" /> },
  unknown: { cls: "bg-muted text-muted-foreground", icon: <Info className="h-3.5 w-3.5" /> },
};
export const CLASS_LABEL: Record<ClassId, string> = {
  significantly_undervalued: "Significantly undervalued", undervalued: "Undervalued", fairly_valued: "Fairly valued",
  overvalued: "Overvalued", significantly_overvalued: "Significantly overvalued", unknown: "Not determinable",
};

export function ClassBadge({ id, label, large }: { id: ClassId | ""; label?: string; large?: boolean }) {
  const k = (id || "unknown") as ClassId;
  const s = CLASS_STYLE[k];
  return (
    <span className={cx("inline-flex items-center gap-1 whitespace-nowrap rounded-md font-semibold", s.cls,
      large ? "px-2.5 py-1 text-sm" : "px-1.5 py-0.5 text-[11px]")}>
      {s.icon}{label || CLASS_LABEL[k]}
    </span>
  );
}

const SOURCE_TONE: Record<Source, "info" | "warn" | "neutral" | "good"> = { reported: "good", estimate: "warn", assumption: "info", derived: "neutral" };
const SOURCE_LABEL: Record<Source, string> = { reported: "Reported", estimate: "Analyst estimate", assumption: "Assumption", derived: "Derived" };
export const SourceBadge = ({ s }: { s: Source }) => <Pill tone={SOURCE_TONE[s]}>{SOURCE_LABEL[s]}</Pill>;

function inputValue(i: MethodInput, cur: string) {
  if (i.value === null) return "—";
  switch (i.unit) {
    case "money": return Math.abs(i.value) >= 1e5 ? compact(i.value) : money(i.value, cur);
    case "pct": return `${i.value.toFixed(2)}%`;
    case "x": return mult(i.value);
    case "shares": return compact(i.value);
    case "years": return `${i.value} yrs`;
    default: return num(i.value, 2);
  }
}

type Tab = "overview" | "models" | "scenarios" | "fundamentals" | "report" | "data";

// ---------------------------------------------------------------- main
export default function ValuationReport({ a, r, preview, recalcBusy, onRecalc, onDiscardPreview, onNarrative }: {
  a: AnalysisDetail; r: ValuationResult; preview: boolean; recalcBusy: boolean;
  onRecalc: (o: Overrides, save: boolean) => void; onDiscardPreview: () => void; onNarrative: () => void;
}) {
  const [tab, setTab] = useState<Tab>("overview");
  const tabs: { id: Tab; label: string }[] = [
    { id: "overview", label: "Overview" }, { id: "models", label: "Valuation models" }, { id: "scenarios", label: "Scenarios" },
    { id: "fundamentals", label: "Fundamentals" }, { id: "report", label: "AI report" }, { id: "data", label: "Data & method" },
  ];
  return (
    <div className="space-y-4">
      {preview && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-blue-300/60 bg-blue-50 px-4 py-2.5 text-sm text-blue-900 dark:border-blue-800 dark:bg-blue-950/30 dark:text-blue-200">
          <Info className="h-4 w-4 shrink-0" /> Preview with your edited assumptions: not saved yet.
          <span className="ml-auto flex gap-2">
            <button onClick={onDiscardPreview} className="rounded-md border border-current/30 px-2 py-0.5 text-xs font-medium hover:bg-blue-100 dark:hover:bg-blue-900/40">Discard</button>
          </span>
        </div>
      )}
      <SummaryDashboard r={r} />
      <Segmented ariaLabel="Report section" value={tab} onChange={setTab} options={tabs} size="sm" />
      {tab === "overview" && <Overview r={r} />}
      {tab === "models" && <Models r={r} />}
      {tab === "scenarios" && (
        <div className="space-y-4">
          <ScenarioEditor r={r} busy={recalcBusy} onRun={onRecalc} />
          <div className="grid gap-4 xl:grid-cols-2">
            <ProjectionChart r={r} />
            <SensitivityHeatmap r={r} />
          </div>
        </div>
      )}
      {tab === "fundamentals" && <Fundamentals r={r} />}
      {tab === "report" && <AiReport n={a.narrative} r={r} onRegenerate={onNarrative} preview={preview} />}
      {tab === "data" && <DataMethod r={r} />}
      <p className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">{r.disclaimer}</p>
    </div>
  );
}

// ---------------------------------------------------------------- summary
function SummaryDashboard({ r }: { r: ValuationResult }) {
  const s = r.summary, cur = s.currency, co = r.company;
  return (
    <Card>
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3 border-b border-border px-4 py-4 sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="truncate text-lg font-semibold tracking-tight">{co.name}</h2>
            <span className="text-sm font-medium text-muted-foreground">{co.symbol}</span>
          </div>
          <div className="mt-1 flex flex-wrap gap-1.5 text-[11px]">
            <Pill>{co.exchange}</Pill>
            {co.sector && <Pill>{co.sector}</Pill>}
            {co.industry && <Pill>{co.industry}</Pill>}
            <Pill>{co.currency}{co.financial_currency && co.financial_currency !== co.currency ? ` (reports in ${co.financial_currency})` : ""}</Pill>
            <Pill tone="info" title={co.type_reasons.join(" ")}>Valued as: {co.type_label}</Pill>
          </div>
          <p className="mt-1.5 text-[11px] text-muted-foreground">
            Price as of {when(s.price_as_of)} · statements to {r.data.statements_as_of} · data fetched {when(r.data.fetched_at)}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <ClassBadge id={s.classification.id} label={s.classification.label} large />
          <ScoreRing value={s.confidence.score} label="Confidence" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 sm:p-4 xl:grid-cols-7">
        <Kpi label="Current price" value={money(s.price, cur)} sub={co.exchange} />
        <Kpi label="Intrinsic value" value={money(s.intrinsic_value, cur)} sub={`Weighted, ${s.methods_used} model${s.methods_used === 1 ? "" : "s"}`} valueCls="text-blue-700 dark:text-blue-300" />
        <Kpi label="Bear case" value={money(s.bear, cur)} sub="Pessimistic" />
        <Kpi label="Bull case" value={money(s.bull, cur)} sub="Optimistic" />
        <Kpi label="Upside / downside" value={pct(s.upside_pct, 1)} valueCls={signCls(s.upside_pct)} sub="Base vs price" />
        <Kpi label="Margin of safety" value={s.margin_of_safety_pct === null ? "—" : `${s.margin_of_safety_pct.toFixed(1)}%`}
          valueCls={signCls(s.margin_of_safety_pct)} sub="(IV − price) / IV" hint="Positive: the price is below intrinsic value by this share of the value." />
        <Kpi label="Entry price" value={money(s.entry_price, cur)} sub={`At ${s.margin_of_safety_setting}% margin of safety`} valueCls="text-emerald-700 dark:text-emerald-300" />
      </div>
      <div className="px-4 pb-3 sm:px-5"><ValuationRange r={r} /></div>
    </Card>
  );
}

function ConfidenceCard({ r }: { r: ValuationResult }) {
  const c = r.summary.confidence;
  const th = r.summary.classification.thresholds;
  return (
    <Card>
      <CardHead title={`Confidence: ${c.label} (${c.score}/100)`} subtitle="How much the result can be relied on, scored on five published criteria" />
      <div className="space-y-3 p-4">
        {c.criteria.map((k) => (
          <div key={k.name}>
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-medium">{k.name}</span>
              <span className="tabular-nums text-muted-foreground">{k.score} / {k.max}</span>
            </div>
            <Meter value={(k.score / k.max) * 100} className="mt-1" />
            <p className="mt-1 text-[11px] text-muted-foreground">{k.detail}</p>
          </div>
        ))}
        <div className="border-t border-border pt-3 text-[11px] text-muted-foreground">
          <div className="mb-1.5 font-medium text-foreground">Classification thresholds (base value vs price)</div>
          <div className="flex flex-wrap gap-1.5">
            <ClassBadge id="significantly_undervalued" label={`≥ +${th.significantly_undervalued}%`} />
            <ClassBadge id="undervalued" label={`+${th.undervalued}% to +${th.significantly_undervalued}%`} />
            <ClassBadge id="fairly_valued" label={`${th.overvalued}% to +${th.undervalued}%`} />
            <ClassBadge id="overvalued" label={`${th.significantly_overvalued}% to ${th.overvalued}%`} />
            <ClassBadge id="significantly_overvalued" label={`≤ ${th.significantly_overvalued}%`} />
          </div>
        </div>
      </div>
    </Card>
  );
}

function WeightsCard({ r }: { r: ValuationResult }) {
  const cur = r.summary.currency;
  const used = r.methods.filter((m) => m.status === "used").sort((x, y) => y.weight - x.weight);
  const other = r.methods.filter((m) => m.status !== "used");
  return (
    <Card>
      <CardHead title="How the intrinsic value is built" subtitle={`Company valued as ${r.company.type_label.toLowerCase()}: model weights depend on that type and on each model's reliability for this company`} />
      <div className="space-y-2.5 p-4">
        {used.map((m) => (
          <div key={m.id}>
            <div className="flex items-baseline gap-2 text-sm">
              <span className="font-medium">{m.label}</span>
              <span className="ml-auto tabular-nums">{money(m.values.base, cur)}</span>
              <span className="w-12 text-right text-xs font-semibold tabular-nums">{(m.weight * 100).toFixed(0)}%</span>
            </div>
            <Meter value={m.weight * 100} className="mt-1" />
            <p className="mt-1 text-[11px] text-muted-foreground">{m.explanation}</p>
          </div>
        ))}
        {other.length > 0 && (
          <div className="border-t border-border pt-2.5 text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground">Not in the average: </span>
            {other.map((m, i) => <span key={m.id}>{i ? "; " : ""}<b>{m.label}</b> ({m.status === "reference" ? `shown for reference${m.values.base !== null ? `, ${money(m.values.base, cur)}` : ""}` : m.base.reason || "not applicable"})</span>)}
          </div>
        )}
      </div>
    </Card>
  );
}

function Overview({ r }: { r: ValuationResult }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <PriceVsValueChart r={r} />
        <MethodsChart r={r} />
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <WeightsCard r={r} />
        <ConfidenceCard r={r} />
      </div>
      <PriceHistoryChart r={r} />
      <HistoricalValueChart r={r} />
      <Flags r={r} />
    </div>
  );
}

function Flags({ r }: { r: ValuationResult }) {
  const f = r.fundamentals.flags;
  if (!f.strengths.length && !f.weaknesses.length) return null;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card>
        <CardHead title="Strengths in the numbers" />
        <ul className="space-y-1.5 p-4 text-sm">{f.strengths.map((s) => <li key={s} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />{s}</li>)}
          {!f.strengths.length && <li className="text-muted-foreground">None stood out.</li>}</ul>
      </Card>
      <Card>
        <CardHead title="Weaknesses in the numbers" />
        <ul className="space-y-1.5 p-4 text-sm">{f.weaknesses.map((s) => <li key={s} className="flex gap-2"><X className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />{s}</li>)}
          {!f.weaknesses.length && <li className="text-muted-foreground">None stood out.</li>}</ul>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------- models
function Models({ r }: { r: ValuationResult }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <MethodsChart r={r} />
        <WeightsCard r={r} />
      </div>
      <Card>
        <CardHead title="Model workings" subtitle="Open a model for its formula, every input with where it came from, and each calculation step" />
        <div className="divide-y divide-border">
          {r.methods.map((m) => <MethodDetail key={m.id} m={m} cur={r.summary.currency} price={r.summary.price} />)}
        </div>
      </Card>
      <SensitivityHeatmap r={r} />
    </div>
  );
}

function MethodDetail({ m, cur, price }: { m: MethodRow; cur: string; price: number }) {
  const [open, setOpen] = useState(false);
  const [sc, setSc] = useState<ScenarioId>("base");
  const steps = sc === "base" ? m.base.steps : m.scenario_detail[sc]?.steps ?? [];
  const status = m.status === "used" ? <Pill tone="good">Weight {(m.weight * 100).toFixed(0)}%</Pill>
    : m.status === "reference" ? <Pill tone="info">Reference only</Pill> : <Pill>Not applicable</Pill>;
  return (
    <div>
      <button onClick={() => setOpen((o) => !o)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-left hover:bg-muted/40 sm:px-5" aria-expanded={open}>
        {open ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
        <span className="font-medium">{m.label}</span>
        {status}
        {m.outlier && <Pill tone="warn" title="Far from the other models: its weight was cut">Outlier</Pill>}
        <span className="ml-auto flex gap-4 text-xs tabular-nums">
          <span className="text-muted-foreground">Bear <b className="text-foreground">{money(m.values.bear, cur)}</b></span>
          <span className="text-muted-foreground">Base <b className="text-foreground">{money(m.values.base, cur)}</b></span>
          <span className="text-muted-foreground">Bull <b className="text-foreground">{money(m.values.bull, cur)}</b></span>
          <span className={cx("w-16 text-right", signCls(m.upside.base))}>{pct(m.upside.base, 1)}</span>
        </span>
      </button>
      {open && (
        <div className="space-y-3 bg-muted/20 px-4 pb-4 pt-1 text-sm sm:px-5 sm:pl-12">
          <p className="text-muted-foreground">{m.description}</p>
          {!m.base.applicable && m.base.reason && <p className="flex gap-2 text-amber-700 dark:text-amber-300"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{m.base.reason}</p>}
          <div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Formula</div>
            <pre className="mt-1 whitespace-pre-wrap rounded-md bg-muted px-3 py-2 font-mono text-xs">{m.formula}</pre>
          </div>
          {m.base.inputs.length > 0 && (
            <div className="stocks-scroll overflow-x-auto">
              <table className="w-full min-w-[520px] text-xs">
                <thead><tr className="text-left text-muted-foreground"><th className="py-1 font-medium">Input (base case)</th><th className="py-1 text-right font-medium">Value</th><th className="py-1 pl-3 font-medium">Type</th><th className="py-1 pl-3 font-medium">Note</th></tr></thead>
                <tbody>{m.base.inputs.map((i) => (
                  <tr key={i.name} className="border-t border-border/60">
                    <td className="py-1">{i.name}</td><td className="py-1 text-right tabular-nums">{inputValue(i, cur)}</td>
                    <td className="py-1 pl-3"><SourceBadge s={i.source} /></td><td className="py-1 pl-3 text-muted-foreground">{i.note}</td>
                  </tr>))}</tbody>
              </table>
            </div>
          )}
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Calculation steps</span>
              <Segmented size="sm" ariaLabel="Scenario" value={sc} onChange={setSc}
                options={[{ id: "bear", label: "Bear" }, { id: "base", label: "Base" }, { id: "bull", label: "Bull" }]} />
            </div>
            {steps.length ? (
              <ol className="mt-1.5 list-decimal space-y-0.5 pl-5 text-xs tabular-nums">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
            ) : <p className="mt-1 text-xs text-muted-foreground">{sc !== "base" && m.scenario_detail[sc]?.reason ? m.scenario_detail[sc].reason : "No calculation for this scenario."}</p>}
          </div>
          {m.base.terminal_share !== null && (
            <p className="text-xs text-muted-foreground">Terminal value is {(m.base.terminal_share * 100).toFixed(0)}% of this value{m.base.terminal_share > 0.75 ? ": most of the value depends on the long-run assumptions." : "."}</p>
          )}
          <p className="text-xs"><b>Weighting:</b> {m.explanation}</p>
          {m.base.notes.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">{m.base.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
          {m.values.base !== null && <p className="text-[11px] text-muted-foreground">Base value vs price {money(price, cur)}: {pct(m.upside.base, 1)}.</p>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- fundamentals
type RowDef = { key: keyof YearRow; label: string; fmt: (v: number | null) => string; kind: "Reported" | "Derived" };
const money0 = (v: number | null) => compact(v);
const ROW_GROUPS: { title: string; rows: RowDef[] }[] = [
  { title: "Income", rows: [
    { key: "revenue", label: "Revenue", fmt: money0, kind: "Reported" },
    { key: "revenue_growth", label: "Revenue growth", fmt: (v) => fp(v), kind: "Derived" },
    { key: "gross_margin", label: "Gross margin", fmt: (v) => fp(v), kind: "Derived" },
    { key: "operating_margin", label: "Operating margin", fmt: (v) => fp(v), kind: "Derived" },
    { key: "net_income", label: "Net income", fmt: money0, kind: "Reported" },
    { key: "net_margin", label: "Net margin", fmt: (v) => fp(v), kind: "Derived" },
    { key: "eps", label: "EPS (diluted)", fmt: (v) => num(v, 2), kind: "Reported" },
    { key: "eps_growth", label: "EPS growth", fmt: (v) => fp(v), kind: "Derived" },
  ] },
  { title: "Cash flow", rows: [
    { key: "operating_cash_flow", label: "Operating cash flow", fmt: money0, kind: "Reported" },
    { key: "capex", label: "Capital expenditure", fmt: money0, kind: "Reported" },
    { key: "free_cash_flow", label: "Free cash flow", fmt: money0, kind: "Derived" },
    { key: "fcf_margin", label: "FCF margin", fmt: (v) => fp(v), kind: "Derived" },
    { key: "fcf_per_share", label: "FCF per share", fmt: (v) => num(v, 2), kind: "Derived" },
    { key: "sbc", label: "Stock-based comp.", fmt: money0, kind: "Reported" },
  ] },
  { title: "Balance sheet", rows: [
    { key: "total_assets", label: "Total assets", fmt: money0, kind: "Reported" },
    { key: "total_liabilities", label: "Total liabilities", fmt: money0, kind: "Reported" },
    { key: "equity", label: "Shareholders' equity", fmt: money0, kind: "Reported" },
    { key: "total_debt", label: "Total debt", fmt: money0, kind: "Reported" },
    { key: "cash", label: "Cash & investments", fmt: money0, kind: "Reported" },
    { key: "debt_to_equity", label: "Debt / equity", fmt: (v) => num(v, 2), kind: "Derived" },
    { key: "current_ratio", label: "Current ratio", fmt: (v) => num(v, 2), kind: "Derived" },
    { key: "interest_coverage", label: "Interest coverage", fmt: (v) => mult(v), kind: "Derived" },
  ] },
  { title: "Returns & shareholders", rows: [
    { key: "roe", label: "Return on equity", fmt: (v) => fp(v), kind: "Derived" },
    { key: "roic", label: "Return on invested capital", fmt: (v) => fp(v), kind: "Derived" },
    { key: "dps", label: "Dividend per share", fmt: (v) => num(v, 2), kind: "Reported" },
    { key: "payout_ratio", label: "Payout ratio", fmt: (v) => fp(v), kind: "Derived" },
    { key: "shares", label: "Diluted shares", fmt: money0, kind: "Reported" },
    { key: "share_change", label: "Share count change", fmt: (v) => fp(v), kind: "Derived" },
    { key: "bvps", label: "Book value per share", fmt: (v) => num(v, 2), kind: "Derived" },
  ] },
  { title: "Valuation at fiscal year end", rows: [
    { key: "year_end_price", label: "Share price", fmt: (v) => num(v, 2), kind: "Reported" },
    { key: "pe", label: "P/E", fmt: mult, kind: "Derived" },
    { key: "pb", label: "P/B", fmt: mult, kind: "Derived" },
    { key: "ps", label: "P/S", fmt: mult, kind: "Derived" },
    { key: "ev_ebitda", label: "EV/EBITDA", fmt: mult, kind: "Derived" },
    { key: "dividend_yield", label: "Dividend yield", fmt: (v) => fp(v, 2), kind: "Derived" },
    { key: "fcf_yield", label: "FCF yield", fmt: (v) => fp(v), kind: "Derived" },
  ] },
];

const EST_LABEL: Record<string, [string, (v: number) => string]> = {
  eps_current_year: ["EPS, current year", (v) => num(v, 2)], eps_next_year: ["EPS, next year", (v) => num(v, 2)],
  forward_eps: ["Forward EPS", (v) => num(v, 2)], earnings_growth_current_year: ["Earnings growth, current year", (v) => fp(v)],
  earnings_growth_next_year: ["Earnings growth, next year", (v) => fp(v)], revenue_growth_current_year: ["Revenue growth, current year", (v) => fp(v)],
  revenue_growth_next_year: ["Revenue growth, next year", (v) => fp(v)], long_term_growth: ["Long-term growth (5y)", (v) => fp(v)],
  target_mean: ["Price target, mean", (v) => num(v, 2)], target_low: ["Price target, low", (v) => num(v, 2)],
  target_high: ["Price target, high", (v) => num(v, 2)], analysts: ["Analysts covering", (v) => String(v)],
};

function Fundamentals({ r }: { r: ValuationResult }) {
  const f = r.fundamentals;
  const years = f.years;
  const g = f.growth;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-8">
        <Kpi label={`Revenue CAGR (${g.years ?? "—"}y)`} value={fp(g.revenue_cagr)} valueCls={signCls(g.revenue_cagr)} />
        <Kpi label="EPS CAGR" value={fp(g.eps_cagr)} valueCls={signCls(g.eps_cagr)} />
        <Kpi label="FCF CAGR" value={fp(g.fcf_cagr)} valueCls={signCls(g.fcf_cagr)} />
        <Kpi label="Book value CAGR" value={fp(g.book_value_cagr)} valueCls={signCls(g.book_value_cagr)} />
        <Kpi label="Share count CAGR" value={fp(g.share_count_cagr)} sub="Negative = buybacks" />
        <Kpi label={`Avg ROE (${f.averages.years ?? "—"}y)`} value={fp(f.averages.roe)} />
        <Kpi label="Avg ROIC" value={fp(f.averages.roic)} />
        <Kpi label="Avg FCF margin" value={fp(f.averages.fcf_margin)} />
      </div>

      <TrendsChart r={r} />

      <Card>
        <CardHead title="Financial history" subtitle={`${years.length} fiscal years from the company's reported statements${r.data.fx ? `, converted at ${r.data.fx.pair} ${r.data.fx.rate.toFixed(4)}` : ""}. Totals in ${r.summary.currency}.`} />
        <div className="stocks-scroll overflow-x-auto">
          <table className="w-full min-w-[640px] text-xs tabular-nums">
            <thead>
              <tr className="border-b border-border text-muted-foreground">
                <th className="sticky left-0 bg-card px-4 py-2 text-left font-medium">Fiscal year</th>
                {years.map((y) => <th key={y.year} className="px-3 py-2 text-right font-medium" title={`Year ended ${y.fiscal_year_end}`}>{y.year}</th>)}
                <th className="px-3 py-2 text-left font-medium">Type</th>
              </tr>
            </thead>
            {ROW_GROUPS.map((grp) => (
              <tbody key={grp.title}>
                <tr><td colSpan={years.length + 2} className="bg-muted/40 px-4 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{grp.title}</td></tr>
                {grp.rows.map((row) => (
                  <tr key={row.key} className="border-b border-border/50">
                    <td className="sticky left-0 bg-card px-4 py-1.5">{row.label}</td>
                    {years.map((y) => <td key={y.year} className="px-3 py-1.5 text-right">{row.fmt(y[row.key] as number | null)}</td>)}
                    <td className="px-3 py-1.5"><Pill tone={row.kind === "Reported" ? "good" : "neutral"}>{row.kind}</Pill></td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        <ValuationHistoryCard r={r} />
        <Card>
          <CardHead title="Analyst estimates" subtitle="Consensus forecasts: these are estimates, not reported figures" />
          <dl className="grid grid-cols-1 gap-x-6 gap-y-1.5 p-4 text-sm sm:grid-cols-2">
            {Object.entries(f.estimates).filter(([k, v]) => v !== null && EST_LABEL[k]).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-2 border-b border-border/50 py-1">
                <dt className="text-muted-foreground">{EST_LABEL[k][0]}</dt>
                <dd className="font-medium tabular-nums">{typeof v === "number" ? EST_LABEL[k][1](v) : v}</dd>
              </div>
            ))}
            {typeof f.estimates.recommendation === "string" && <div className="flex justify-between gap-2 py-1"><dt className="text-muted-foreground">Recommendation</dt><dd className="font-medium capitalize">{String(f.estimates.recommendation).replace(/_/g, " ")}</dd></div>}
            {!Object.values(f.estimates).some((v) => v !== null) && <p className="text-muted-foreground">No analyst estimates available.</p>}
          </dl>
        </Card>
      </div>

      <PeersCard r={r} />

      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHead title={`Competitive advantage (moat)${f.moat.label ? `: ${f.moat.label}` : ""}`} subtitle={f.moat.note} />
          <ul className="space-y-2 p-4 text-sm">
            {f.moat.indicators.map((i) => (
              <li key={i.name} className="flex gap-2">
                {i.passed ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
                <span><b className="font-medium">{i.name}</b> <span className="text-muted-foreground">— {i.detail}</span></span>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHead title="Dividends" subtitle={f.dividends.payer ? `Paid in ${f.dividends.paid_years} of the last ${f.dividends.years_checked} years` : "The company does not pay a regular dividend"} />
          <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
            <Kpi label="Dividend yield" value={fp(f.valuation_now.dividend_yield, 2)} />
            <Kpi label="Dividend CAGR" value={fp(f.dividends.cagr)} valueCls={signCls(f.dividends.cagr)} />
            <Kpi label="Consecutive raises" value={f.dividends.consecutive_increases} sub="years" />
            <Kpi label="Cuts" value={f.dividends.cuts} sub="in the period" />
          </div>
          {f.dividends.by_year.length > 0 && (
            <div className="flex flex-wrap gap-1.5 px-4 pb-4 text-[11px] tabular-nums">
              {f.dividends.by_year.map((d) => <Pill key={d.year}>{d.year}: {num(d.dps, 2)}</Pill>)}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHead title="Risks" subtitle="Derived from the company's figures, its industry and the market's conditions" />
        <div className="grid gap-4 p-4 md:grid-cols-3">
          {([["Company", f.risks.company], ["Industry", f.risks.industry], ["Macro", f.risks.macro]] as const).map(([t, list]) => (
            <div key={t}>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{t}</div>
              <ul className="space-y-1.5 text-sm">{list.map((x) => <li key={x} className="flex gap-2"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />{x}</li>)}
                {!list.length && <li className="text-muted-foreground">None flagged.</li>}</ul>
            </div>
          ))}
        </div>
      </Card>
      <Flags r={r} />
    </div>
  );
}

function ValuationHistoryCard({ r }: { r: ValuationResult }) {
  const h = r.fundamentals.valuation_history;
  const label: Record<string, string> = { pe: "P/E", pb: "P/B", ps: "P/S", ev_ebitda: "EV/EBITDA", dividend_yield: "Dividend yield", fcf_yield: "FCF yield" };
  const f = (k: string, v: number | null) => (k.endsWith("yield") ? fp(v, 2) : mult(v));
  return (
    <Card>
      <CardHead title="Valuation ratios: now vs own history" subtitle="Each fiscal year's ratio at the year-end price" />
      <div className="stocks-scroll overflow-x-auto p-4">
        <table className="w-full min-w-[420px] text-xs tabular-nums">
          <thead><tr className="text-muted-foreground"><th className="py-1 text-left font-medium">Ratio</th><th className="py-1 text-right font-medium">Now</th><th className="py-1 text-right font-medium">Median</th><th className="py-1 text-right font-medium">Low</th><th className="py-1 text-right font-medium">High</th><th className="py-1 text-right font-medium">Years</th></tr></thead>
          <tbody>{Object.entries(h).map(([k, v]) => (
            <tr key={k} className="border-t border-border/60">
              <td className="py-1.5">{label[k] ?? k}</td><td className="py-1.5 text-right font-medium">{f(k, v.now)}</td>
              <td className="py-1.5 text-right">{f(k, v.median)}</td><td className="py-1.5 text-right">{f(k, v.min)}</td>
              <td className="py-1.5 text-right">{f(k, v.max)}</td><td className="py-1.5 text-right text-muted-foreground">{v.n}</td>
            </tr>))}</tbody>
        </table>
      </div>
    </Card>
  );
}

function PeersCard({ r }: { r: ValuationResult }) {
  const p = r.fundamentals.peers;
  const cols: [string, string, (v: number | null) => string][] = [
    ["pe", "P/E", mult], ["forward_pe", "Fwd P/E", mult], ["pb", "P/B", mult], ["ps", "P/S", mult], ["ev_ebitda", "EV/EBITDA", mult],
    ["revenue_growth", "Rev. growth", (v) => fp(v)], ["operating_margin", "Op. margin", (v) => fp(v)], ["roe", "ROE", (v) => fp(v)],
    ["debt_to_equity", "D/E", (v) => num(v, 2)], ["dividend_yield", "Div. yield", (v) => fp(v, 2)],
  ];
  return (
    <Card>
      <CardHead title={`Industry peers${p.industry ? ` · ${p.industry}` : ""}`} subtitle={p.basis || "No peer group available"} />
      {p.count === 0 ? <p className="p-4 text-sm text-muted-foreground">No peer data: relative valuation uses the company's own history only.</p> : (
        <div className="stocks-scroll overflow-x-auto">
          <table className="w-full min-w-[820px] text-xs tabular-nums">
            <thead><tr className="border-b border-border text-muted-foreground"><th className="px-4 py-2 text-left font-medium">Company</th>{cols.map(([k, l]) => <th key={k} className="px-2 py-2 text-right font-medium">{l}</th>)}</tr></thead>
            <tbody>
              <tr className="border-b border-border bg-blue-50/60 font-medium dark:bg-blue-950/20">
                <td className="px-4 py-1.5">{r.company.symbol} (this company)</td>
                {cols.map(([k, , fmt]) => <td key={k} className="px-2 py-1.5 text-right">{fmt(p.company[k] ?? null)}</td>)}
              </tr>
              {p.rows.map((row) => (
                <tr key={String(row.symbol)} className="border-b border-border/50">
                  <td className="px-4 py-1.5"><span className="font-medium">{row.symbol}</span> <span className="text-muted-foreground">{row.name}</span></td>
                  {cols.map(([k, , fmt]) => <td key={k} className="px-2 py-1.5 text-right">{fmt(row[k] as number | null)}</td>)}
                </tr>
              ))}
              <tr className="bg-muted/40 font-medium">
                <td className="px-4 py-1.5">Peer median</td>
                {cols.map(([k, , fmt]) => <td key={k} className="px-2 py-1.5 text-right">{fmt(p.medians[k] ?? null)}</td>)}
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------- AI report
function Points({ title, items }: { title: string; items: Point[] }) {
  if (!items?.length) return null;
  return (
    <div>
      <h4 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</h4>
      <ul className="space-y-2 text-sm">
        {items.map((p, i) => (
          <li key={i}><span className="font-medium">{p.point}</span>{p.evidence && <span className="block text-xs text-muted-foreground">{p.evidence}</span>}</li>
        ))}
      </ul>
    </div>
  );
}

function AiReport({ n, r, onRegenerate, preview }: { n: NarrativeState | null; r: ValuationResult; onRegenerate: () => void; preview: boolean }) {
  const running = n?.status === "running";
  const rep = n?.report;
  return (
    <Card>
      <CardHead title={<span className="flex items-center gap-1.5"><Sparkles className="h-4 w-4" /> Analyst report</span>}
        subtitle={n?.provider === "rules" ? "AI was unavailable, so this summary was written by fixed rules from the computed figures"
          : n?.provider ? `Written by ${n.provider === "claude" ? "Claude" : "ChatGPT"}${n.model ? ` (${n.model})` : ""} from the computed figures${n.generated_at ? `, ${when(n.generated_at)}` : ""}. The AI interprets; it does not change any number.`
            : "The AI interprets the computed figures; it does not change any number."}
        actions={
          <button onClick={onRegenerate} disabled={running || preview} title={preview ? "Save your assumptions first" : undefined}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-50">
            {running ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} {rep ? "Rewrite" : "Write report"}
          </button>
        } />
      <div className="space-y-5 p-4 sm:p-5">
        {n?.stale && !running && <p className="flex gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-950/30 dark:text-amber-200"><AlertTriangle className="h-4 w-4 shrink-0" />The assumptions changed after this report was written: rewrite it to match the current figures.</p>}
        {n?.note && <p className="text-xs text-muted-foreground">{n.note}</p>}
        {running && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Writing the report…</p>}
        {n?.status === "failed" && <p className="text-sm text-red-600">The report could not be written{n.error ? `: ${n.error}` : "."}</p>}
        {!rep && !running && n?.status !== "failed" && <p className="text-sm text-muted-foreground">No report yet.</p>}
        {rep && (
          <>
            <div>
              <h3 className="text-base font-semibold">{rep.headline}</h3>
              <p className="mt-1.5 text-sm leading-relaxed">{rep.summary}</p>
            </div>
            <div className="rounded-lg border border-border bg-muted/30 p-3">
              <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Valuation view</h4>
              <p className="text-sm leading-relaxed">{rep.valuation_view}</p>
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              <Points title="Key value drivers" items={rep.key_value_drivers} />
              <Points title="Why the price differs from the value" items={rep.price_gap_reasons} />
              <Points title="Strengths" items={rep.strengths} />
              <Points title="Weaknesses" items={rep.weaknesses} />
              <Points title="Growth opportunities" items={rep.growth_opportunities} />
              <Points title="What would invalidate this valuation" items={rep.invalidation_factors} />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div><h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Competitive position</h4><p className="text-sm leading-relaxed">{rep.competitive_position}</p></div>
              <div><h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Is the valuation sustainable?</h4><p className="text-sm leading-relaxed">{rep.valuation_sustainability}</p></div>
            </div>
            <div className="grid gap-5 md:grid-cols-3">
              <Points title="Company risks" items={rep.company_risks} />
              <Points title="Industry risks" items={rep.industry_risks} />
              <Points title="Macro risks" items={rep.macro_risks} />
            </div>
            {rep.data_caveats?.length > 0 && (
              <div>
                <h4 className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Data caveats</h4>
                <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">{rep.data_caveats.map((c) => <li key={c}>{c}</li>)}</ul>
              </div>
            )}
          </>
        )}
        <p className="text-[11px] text-muted-foreground">Figures quoted come from the {r.data.provider} data and the engine above; check them against the Models and Fundamentals tabs.</p>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- data & method
function DataMethod({ r }: { r: ValuationResult }) {
  const k = r.cost_of_capital, d = r.data;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHead title="Discount rates" subtitle="CAPM cost of equity and WACC, before scenario adjustments" />
          <div className="grid grid-cols-2 gap-2 p-4 sm:grid-cols-4">
            <Kpi label="Risk-free" value={`${k.risk_free.toFixed(2)}%`} sub={k.risk_free_source} />
            <Kpi label="Beta" value={num(k.beta, 2)} sub={k.beta_raw !== null && k.beta_raw !== k.beta ? `raw ${num(k.beta_raw, 2)}, clipped` : "5y monthly"} />
            <Kpi label="Cost of equity" value={`${k.cost_of_equity.toFixed(2)}%`} />
            <Kpi label="WACC" value={`${k.wacc.toFixed(2)}%`} />
          </div>
          <ol className="list-decimal space-y-0.5 px-4 pb-4 pl-9 text-xs tabular-nums text-muted-foreground">{k.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
        </Card>
        <Card>
          <CardHead title="Data" subtitle={`Provider: ${d.provider}`} />
          <dl className="space-y-1.5 p-4 text-sm">
            {([["Data fetched", when(d.fetched_at)], ["Price as of", when(d.price_as_of)], ["Latest annual statements", d.statements_as_of],
              ["Trailing twelve months to", d.ttm_period_end ?? "not available"],
              ["Currency conversion", d.fx ? `${d.fx.pair} at ${d.fx.rate.toFixed(4)} (${d.fx.as_of})` : "none needed"],
              ["Stock splits (adjusted for)", d.splits.length ? d.splits.map((s) => `${s.date} ${s.ratio}:1`).join(", ") : "none in the period"],
            ] as const).map(([l, v]) => (
              <div key={l} className="flex justify-between gap-3 border-b border-border/50 py-1"><dt className="text-muted-foreground">{l}</dt><dd className="text-right font-medium">{v}</dd></div>
            ))}
          </dl>
          <div className="px-4 pb-4">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sources</div>
            <ul className="space-y-1 text-xs">
              {d.sources.map((s) => (
                <li key={s.url + s.name}><a href={s.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">{s.name}<ExternalLink className="h-3 w-3" /></a> <span className="text-muted-foreground">— {s.used_for}</span></li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
      {d.warnings.length > 0 && (
        <Card>
          <CardHead title="Data warnings" subtitle="Gaps and adjustments: missing figures are left out, never filled in" />
          <ul className="space-y-1.5 p-4 text-sm">{d.warnings.map((w) => <li key={w} className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />{w}</li>)}</ul>
        </Card>
      )}
      <Card>
        <CardHead title="Method" subtitle="How the result is produced" />
        <div className="space-y-2 p-4 text-sm leading-relaxed">
          <p><b>Company type.</b> {r.company.type_reasons.join(" ")} The type decides which models apply and their starting weights.</p>
          <p><b>Models.</b> Each model is computed in bear, base and bull scenarios. A model is excluded when its inputs are missing or meaningless for this company (for example negative earnings for an earnings model), and the reason is shown.</p>
          <p><b>Weights.</b> {r.assumptions.weights_note}</p>
          <p><b>Labels.</b> <SourceBadge s="reported" /> figures come straight from the statements; <SourceBadge s="derived" /> figures are computed from them; <SourceBadge s="estimate" /> figures are analyst consensus; <SourceBadge s="assumption" /> values are this model's assumptions, editable in Scenarios. Projections are always assumptions.</p>
          <p className="text-xs text-muted-foreground">Engine version {r.engine_version}.</p>
        </div>
      </Card>
    </div>
  );
}
