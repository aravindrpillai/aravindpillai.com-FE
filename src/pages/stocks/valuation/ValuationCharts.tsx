/**
 * Charts of the intrinsic value view (recharts). Colours reuse the validated categorical slots of PriceChart.tsx in
 * fixed order (slot 1 blue = intrinsic value / the company, slot 2 orange, slot 3 green, slot 4 amber); the current
 * price is always the neutral ink line. One y-axis per chart; every chart has a tooltip and a table view.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Table2, BarChart3 } from "lucide-react";
import type { ScenarioId, ValuationResult } from "@/lib/valuationApi";
import { money } from "../format";
import { Card, CardHead, Segmented, cx } from "../ui";

const PALETTE = {
  light: { s1: "#2a78d6", s2: "#eb6834", s3: "#1baf7a", s4: "#eda100", muted: "#b9c8db", grid: "#e7e5e0", axis: "#52514e", ink: "#1f2328", neg: "#eb6834", pos: "#2a78d6", mid: "#efeeea" },
  dark: { s1: "#3987e5", s2: "#d95926", s3: "#199e70", s4: "#c98500", muted: "#3d4a5c", grid: "#2e2e2c", axis: "#c3c2b7", ink: "#ecebe6", neg: "#d95926", pos: "#3987e5", mid: "#2b2b29" },
};

export function useDark() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  useEffect(() => {
    const obs = new MutationObserver(() => setDark(document.documentElement.classList.contains("dark")));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => obs.disconnect();
  }, []);
  return dark;
}
export const usePalette = () => (useDark() ? PALETTE.dark : PALETTE.light);

export const compact = (v: number | null | undefined) => {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const a = Math.abs(v);
  const s = a >= 1e12 ? `${(a / 1e12).toFixed(2)}T` : a >= 1e9 ? `${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : a.toFixed(2);
  return (v < 0 ? "−" : "") + s;
};

const axis = (c: typeof PALETTE.light) => ({ stroke: c.axis, fontSize: 11, tickLine: false, axisLine: false }) as const;

function TipBox({ title, rows }: { title?: ReactNode; rows: { label: ReactNode; value: ReactNode; color?: string }[] }) {
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-lg">
      {title && <div className="mb-1 font-semibold">{title}</div>}
      {rows.map((r, i) => (
        <div key={i} className="flex items-center gap-2">
          {r.color && <span className="h-2 w-2 rounded-sm" style={{ background: r.color }} />}
          <span className="text-muted-foreground">{r.label}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

/** Card with a chart/table toggle. */
export function ChartFrame({ title, subtitle, actions, table, children, className }: {
  title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; className?: string;
  table?: { head: ReactNode[]; rows: ReactNode[][] }; children: ReactNode;
}) {
  const [view, setView] = useState<"chart" | "table">("chart");
  return (
    <Card className={className}>
      <CardHead title={title} subtitle={subtitle} actions={<>
        {actions}
        {table && (
          <Segmented ariaLabel="Chart or table" size="sm" value={view} onChange={setView}
            options={[{ id: "chart", label: <BarChart3 className="h-3.5 w-3.5" /> }, { id: "table", label: <Table2 className="h-3.5 w-3.5" /> }]} />
        )}
      </>} />
      <div className="p-3 sm:p-4">
        {view === "chart" || !table ? children : (
          <div className="stocks-scroll max-h-80 overflow-auto">
            <table className="w-full text-xs tabular-nums">
              <thead><tr>{table.head.map((h, i) => <th key={i} className={cx("border-b border-border px-2 py-1.5 font-medium text-muted-foreground", i ? "text-right" : "text-left")}>{h}</th>)}</tr></thead>
              <tbody>{table.rows.map((r, i) => <tr key={i} className="border-b border-border/60">{r.map((c, j) => <td key={j} className={cx("px-2 py-1.5", j ? "text-right" : "text-left")}>{c}</td>)}</tr>)}</tbody>
            </table>
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- price vs value + scenario range
export function PriceVsValueChart({ r }: { r: ValuationResult }) {
  const c = usePalette();
  const s = r.summary, cur = s.currency;
  const data = [
    { name: "Current price", value: s.price, fill: c.ink },
    { name: "Bear case", value: s.bear, fill: c.muted },
    { name: "Intrinsic value (base)", value: s.base, fill: c.s1 },
    { name: "Bull case", value: s.bull, fill: c.muted },
    { name: `Entry price (${s.margin_of_safety_setting}% MoS)`, value: s.entry_price, fill: c.s3 },
  ].filter((d) => d.value !== null);
  return (
    <ChartFrame title="Market price vs intrinsic value" subtitle="Bear, base and bull scenario values against today's price"
      table={{ head: ["", "Value", "vs price"], rows: data.map((d) => [d.name, money(d.value, cur), d.name === "Current price" ? "—" : `${(((d.value as number) / s.price - 1) * 100).toFixed(1)}%`]) }}>
      <div className="h-64">
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 8, bottom: 0 }} barCategoryGap={8}>
            <CartesianGrid horizontal={false} stroke={c.grid} />
            <XAxis type="number" {...axis(c)} tickFormatter={(v) => compact(v)} domain={[0, "auto"]} />
            <YAxis type="category" dataKey="name" width={150} {...axis(c)} />
            <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} content={({ active, payload }) => active && payload?.length ? (
              <TipBox title={payload[0].payload.name} rows={[{ label: "Value", value: money(payload[0].value as number, cur) },
                { label: "vs price", value: `${(((payload[0].value as number) / s.price - 1) * 100).toFixed(1)}%` }]} />) : null} />
            <ReferenceLine x={s.price} stroke={c.ink} strokeDasharray="4 3" label={{ value: "price", position: "top", fontSize: 10, fill: c.axis }} />
            <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={22}>
              {data.map((d) => <Cell key={d.name} fill={d.fill} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

/** Bear → bull range as a band with markers for base, price and entry. */
export function ValuationRange({ r }: { r: ValuationResult }) {
  const c = usePalette();
  const s = r.summary, cur = s.currency;
  if (s.bear === null || s.bull === null || s.base === null) return null;
  const lo = Math.min(s.bear, s.price, s.entry_price ?? s.bear) * 0.9, hi = Math.max(s.bull, s.price) * 1.05;
  const x = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  const marks: { v: number; label: string; color: string; up: boolean }[] = [
    { v: s.price, label: `Price ${money(s.price, cur)}`, color: c.ink, up: true },
    { v: s.base, label: `Base ${money(s.base, cur)}`, color: c.s1, up: false },
  ];
  return (
    <div className="px-1 pb-2 pt-7">
      <div className="relative h-3 rounded-full" style={{ background: c.mid }}>
        <div className="absolute inset-y-0 rounded-full" title={`Bear ${money(s.bear, cur)} – Bull ${money(s.bull, cur)}`}
          style={{ left: x(s.bear), width: `calc(${x(s.bull)} - ${x(s.bear)})`, background: c.s1, opacity: 0.25 }} />
        {s.entry_price !== null && (
          <div className="absolute -top-1 h-5 w-0.5" style={{ left: x(s.entry_price), background: c.s3 }} title={`Entry price ${money(s.entry_price, cur)}`} />
        )}
        {marks.map((m) => (
          <div key={m.label} className="group absolute -top-1.5 -translate-x-1/2" style={{ left: x(m.v) }}>
            <div className="h-6 w-1.5 rounded-full ring-2 ring-card" style={{ background: m.color }} />
            <div className={cx("absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-[11px] font-medium", m.up ? "-top-5" : "top-7")}>{m.label}</div>
          </div>
        ))}
      </div>
      <div className="mt-8 flex justify-between text-[11px] text-muted-foreground">
        <span>Bear {money(s.bear, cur)}</span>
        {s.entry_price !== null && <span style={{ color: c.s3 }}>▮ entry {money(s.entry_price, cur)}</span>}
        <span>Bull {money(s.bull, cur)}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- methods
export function MethodsChart({ r }: { r: ValuationResult }) {
  const c = usePalette();
  const [sc, setSc] = useState<ScenarioId>("base");
  const cur = r.summary.currency;
  const data = r.methods.filter((m) => m.values[sc] !== null).map((m) => ({
    name: m.label.replace(" (multiples)", "").replace(" (Buffett)", ""), value: m.values[sc] as number,
    weight: m.weight, status: m.status, outlier: m.outlier,
  }));
  const consolidated = r.summary[sc];
  return (
    <ChartFrame title="Intrinsic value by method" subtitle="Faded bars carry no weight (reference only); outliers keep 25 % of their weight"
      actions={<Segmented ariaLabel="Scenario" size="sm" value={sc} onChange={setSc}
        options={[{ id: "bear", label: "Bear" }, { id: "base", label: "Base" }, { id: "bull", label: "Bull" }]} />}
      table={{ head: ["Method", "Value", "Weight", "Status"], rows: data.map((d) => [d.name, money(d.value, cur), `${(d.weight * 100).toFixed(1)}%`, d.outlier ? "outlier" : d.status]) }}>
      <div className="h-72">
        <ResponsiveContainer>
          <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24, top: 14, bottom: 0 }} barCategoryGap={6}>
            <CartesianGrid horizontal={false} stroke={c.grid} />
            <XAxis type="number" {...axis(c)} tickFormatter={(v) => compact(v)} />
            <YAxis type="category" dataKey="name" width={150} {...axis(c)} />
            <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} content={({ active, payload }) => active && payload?.length ? (
              <TipBox title={payload[0].payload.name} rows={[
                { label: "Value", value: money(payload[0].payload.value, cur) },
                { label: "Weight", value: `${(payload[0].payload.weight * 100).toFixed(1)}%` },
                { label: "vs price", value: `${((payload[0].payload.value / r.summary.price - 1) * 100).toFixed(1)}%` }]} />) : null} />
            <ReferenceLine x={r.summary.price} stroke={c.ink} strokeDasharray="4 3" label={{ value: "price", position: "top", fontSize: 10, fill: c.axis }} />
            {consolidated !== null && <ReferenceLine x={consolidated} stroke={c.s1} strokeDasharray="2 2" label={{ value: "weighted", position: "top", fontSize: 10, fill: c.s1 }} />}
            <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={20}>
              {data.map((d) => <Cell key={d.name} fill={d.weight > 0 ? c.s1 : c.muted} fillOpacity={d.outlier ? 0.55 : 1} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- price history
const RANGES = [{ id: "1y", label: "1Y", weeks: 52 }, { id: "3y", label: "3Y", weeks: 156 }, { id: "5y", label: "5Y", weeks: 260 }, { id: "max", label: "10Y", weeks: 99999 }] as const;
type RangeId = (typeof RANGES)[number]["id"];

export function PriceHistoryChart({ r }: { r: ValuationResult }) {
  const c = usePalette();
  const [range, setRange] = useState<RangeId>("5y");
  const cur = r.summary.currency, s = r.summary;
  const data = useMemo(() => {
    const w = RANGES.find((x) => x.id === range)!.weeks;
    return r.charts.price_history.slice(-w);
  }, [r, range]);
  if (!data.length) return null;
  const vals = data.map((d) => d.close).concat([s.intrinsic_value ?? 0, s.bear ?? 0]);
  return (
    <ChartFrame title="Price history vs today's intrinsic value" subtitle="Weekly close (split-adjusted, not dividend-adjusted)"
      actions={<Segmented ariaLabel="Range" size="sm" value={range} onChange={setRange} options={RANGES.map((x) => ({ id: x.id, label: x.label }))} />}
      table={{ head: ["Week", "Close"], rows: data.slice().reverse().map((d) => [d.t, money(d.close, cur)]) }}>
      <div className="h-72">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ left: 4, right: 16, top: 16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="t" {...axis(c)} minTickGap={48} tickFormatter={(t: string) => t.slice(0, 7)} />
            <YAxis {...axis(c)} width={56} domain={[Math.min(...vals) * 0.9, Math.max(...vals) * 1.05]} tickFormatter={(v) => compact(v)} />
            <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
              <TipBox title={label} rows={[{ label: "Close", value: money(payload[0].value as number, cur), color: c.s1 },
                ...(s.intrinsic_value ? [{ label: "vs intrinsic value", value: `${(((payload[0].value as number) / s.intrinsic_value - 1) * 100).toFixed(1)}%` }] : [])]} />) : null} />
            <Line dataKey="close" stroke={c.s1} strokeWidth={2} dot={false} name="Close" isAnimationActive={false} />
            {s.intrinsic_value !== null && <ReferenceLine y={s.intrinsic_value} stroke={c.s3} strokeWidth={2} strokeDasharray="5 3"
              label={{ value: `Intrinsic value ${money(s.intrinsic_value, cur)}`, position: "insideTopLeft", fontSize: 11, fill: c.axis }} />}
            {s.bear !== null && <ReferenceLine y={s.bear} stroke={c.muted} strokeDasharray="2 3" label={{ value: "bear", position: "insideBottomRight", fontSize: 10, fill: c.axis }} />}
            {s.bull !== null && <ReferenceLine y={s.bull} stroke={c.muted} strokeDasharray="2 3" label={{ value: "bull", position: "insideTopRight", fontSize: 10, fill: c.axis }} />}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- fundamentals trends
type TrendView = "amounts" | "margins" | "per_share";
export function TrendsChart({ r }: { r: ValuationResult }) {
  const c = usePalette();
  const [view, setView] = useState<TrendView>("amounts");
  const cur = r.summary.currency;
  const years = r.fundamentals.years;
  const series = view === "amounts"
    ? [{ k: "revenue", l: "Revenue", col: c.s1 }, { k: "net_income", l: "Net income", col: c.s2 }, { k: "free_cash_flow", l: "Free cash flow", col: c.s3 }]
    : view === "margins"
      ? [{ k: "gross_margin", l: "Gross margin", col: c.s1 }, { k: "operating_margin", l: "Operating margin", col: c.s2 }, { k: "net_margin", l: "Net margin", col: c.s3 }, { k: "fcf_margin", l: "FCF margin", col: c.s4 }]
      : [{ k: "eps", l: "EPS", col: c.s1 }, { k: "fcf_per_share", l: "FCF / share", col: c.s2 }, { k: "dps", l: "Dividend / share", col: c.s3 }];
  const pctView = view === "margins";
  const fmt = (v: number | null | undefined) => v === null || v === undefined ? "—" : pctView ? `${(v * 100).toFixed(1)}%` : view === "amounts" ? compact(v) : money(v, cur);
  const data = years.map((y) => ({ year: y.year, ...Object.fromEntries(series.map((s) => [s.k, (y as unknown as Record<string, number | null>)[s.k]])) }));
  return (
    <ChartFrame title="Historical revenue, earnings and free cash flow" subtitle={`Reported, fiscal years ${years[0]?.year ?? ""}–${years[years.length - 1]?.year ?? ""} · ${cur}`}
      actions={<Segmented ariaLabel="Measure" size="sm" value={view} onChange={setView}
        options={[{ id: "amounts", label: "Totals" }, { id: "margins", label: "Margins" }, { id: "per_share", label: "Per share" }]} />}
      table={{ head: ["Year", ...series.map((s) => s.l)], rows: data.map((d) => [d.year, ...series.map((s) => fmt((d as Record<string, unknown>)[s.k] as number | null))]) }}>
      <div className="h-72">
        <ResponsiveContainer>
          {pctView ? (
            <LineChart data={data} margin={{ left: 4, right: 16, top: 8, bottom: 0 }}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="year" {...axis(c)} />
              <YAxis {...axis(c)} width={48} tickFormatter={(v) => `${(v * 100).toFixed(0)}%`} />
              <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
                <TipBox title={`FY ${label}`} rows={payload.map((p) => ({ label: p.name, value: fmt(p.value as number), color: p.color }))} />) : null} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine y={0} stroke={c.axis} />
              {series.map((s) => <Line key={s.k} dataKey={s.k} name={s.l} stroke={s.col} strokeWidth={2} dot={{ r: 4 }} connectNulls={false} />)}
            </LineChart>
          ) : (
            <BarChart data={data} margin={{ left: 4, right: 16, top: 8, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="year" {...axis(c)} />
              <YAxis {...axis(c)} width={56} tickFormatter={(v) => compact(v)} />
              <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} content={({ active, payload, label }) => active && payload?.length ? (
                <TipBox title={`FY ${label}`} rows={payload.map((p) => ({ label: p.name, value: fmt(p.value as number), color: p.color }))} />) : null} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <ReferenceLine y={0} stroke={c.axis} />
              {series.map((s) => <Bar key={s.k} dataKey={s.k} name={s.l} fill={s.col} radius={[4, 4, 0, 0]} maxBarSize={28} />)}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- projections
export function ProjectionChart({ r }: { r: ValuationResult }) {
  const c = usePalette();
  const p = r.projections;
  const cur = r.summary.currency;
  if (!p.available || !p.scenarios) {
    return <ChartFrame title="Projected cash flows"><p className="text-sm text-muted-foreground">{p.reason}</p></ChartFrame>;
  }
  const key = p.value_key || "value";
  const n = p.scenarios.base.length;
  const data = Array.from({ length: n }, (_, i) => ({
    year: `Y${i + 1}`,
    bear: p.scenarios!.bear[i]?.[key] ?? null, base: p.scenarios!.base[i]?.[key] ?? null, bull: p.scenarios!.bull[i]?.[key] ?? null,
    pv: p.scenarios!.base[i]?.pv ?? null, growth: p.scenarios!.base[i]?.growth ?? null,
  }));
  const fmt = (v: number | null) => (p.per_share ? money(v, cur) : compact(v));
  return (
    <ChartFrame title={`Projected ${p.metric?.toLowerCase()} — next ${n} years`}
      subtitle={`Model-generated projection (${r.methods.find((m) => m.id === p.method)?.label}); bars = base case, lines = bear / bull`}
      table={{ head: ["Year", "Bear", "Base", "Bull", "PV (base)", "Growth (base)"], rows: data.map((d) => [d.year, fmt(d.bear), fmt(d.base), fmt(d.bull), fmt(d.pv), d.growth === null ? "—" : `${d.growth}%`]) }}>
      <div className="h-72">
        <ResponsiveContainer>
          <ComposedChart data={data} margin={{ left: 4, right: 16, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="year" {...axis(c)} />
            <YAxis {...axis(c)} width={56} tickFormatter={(v) => compact(v)} />
            <Tooltip cursor={{ fill: "hsl(var(--muted))", opacity: 0.4 }} content={({ active, payload, label }) => active && payload?.length ? (
              <TipBox title={label} rows={[
                { label: "Bear", value: fmt(payload[0].payload.bear), color: c.s2 },
                { label: "Base", value: fmt(payload[0].payload.base), color: c.s1 },
                { label: "Bull", value: fmt(payload[0].payload.bull), color: c.s3 },
                { label: "PV of base", value: fmt(payload[0].payload.pv) },
                { label: "Growth (base)", value: payload[0].payload.growth === null ? "—" : `${payload[0].payload.growth}%` }]} />) : null} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <ReferenceLine y={0} stroke={c.axis} />
            <Bar dataKey="base" name="Base" fill={c.s1} radius={[4, 4, 0, 0]} maxBarSize={30} />
            <Bar dataKey="pv" name="Present value (base)" fill={c.muted} radius={[4, 4, 0, 0]} maxBarSize={30} />
            <Line dataKey="bear" name="Bear" stroke={c.s2} strokeWidth={2} />
            <Line dataKey="bull" name="Bull" stroke={c.s3} strokeWidth={2} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- sensitivity heatmap
export function SensitivityHeatmap({ r }: { r: ValuationResult }) {
  const c = usePalette();
  const s = r.sensitivity, cur = r.summary.currency;
  const [hover, setHover] = useState<[number, number] | null>(null);
  const maxAbs = Math.max(10, ...s.grid.flat().map((x) => Math.abs(x.upside ?? 0)));
  const bg = (u: number | null) => {
    if (u === null) return "transparent";
    const t = Math.min(1, Math.abs(u) / maxAbs);
    const col = u >= 0 ? c.pos : c.neg;
    return `color-mix(in srgb, ${col} ${Math.round(8 + t * 62)}%, ${c.mid})`;
  };
  const mid = Math.floor(s.grid.length / 2), midc = Math.floor(s.wacc.length / 2);
  return (
    <ChartFrame title="Sensitivity: discount rate × growth" subtitle="Weighted intrinsic value; colour = above (blue) or below (orange) today's price">
      <div className="stocks-scroll overflow-x-auto">
        <table className="w-full min-w-[560px] border-separate border-spacing-0.5 text-center text-xs tabular-nums">
          <thead>
            <tr>
              <th className="px-2 py-1 text-left text-[11px] font-medium text-muted-foreground">Revenue growth ↓ / WACC →</th>
              {s.wacc.map((w, j) => <th key={j} className={cx("px-2 py-1 font-medium", j === midc ? "text-foreground" : "text-muted-foreground")}>{w.toFixed(2)}%</th>)}
            </tr>
          </thead>
          <tbody>
            {s.grid.map((row, i) => (
              <tr key={i}>
                <th className={cx("px-2 py-1 text-left font-medium", i === mid ? "text-foreground" : "text-muted-foreground")}>{s.revenue_growth[i].toFixed(1)}%</th>
                {row.map((cell, j) => (
                  <td key={j} onMouseEnter={() => setHover([i, j])} onMouseLeave={() => setHover(null)}
                    title={cell.value === null ? "Not valid (terminal growth ≥ discount rate)" :
                      `Revenue growth ${s.revenue_growth[i]}%, earnings growth ${s.earnings_growth[i]}%, WACC ${s.wacc[j]}%, cost of equity ${s.cost_of_equity[j]}% → ${money(cell.value, cur)} (${cell.upside}% vs price)`}
                    className={cx("rounded px-1.5 py-2 transition", i === mid && j === midc && "ring-2 ring-foreground/70",
                      hover && (hover[0] === i || hover[1] === j) && "outline outline-1 outline-foreground/30")}
                    style={{ background: bg(cell.upside) }}>
                    <div className="font-semibold">{cell.value === null ? "n/a" : compact(cell.value)}</div>
                    <div className="text-[10px] text-muted-foreground">{cell.upside === null ? "" : `${cell.upside > 0 ? "+" : ""}${cell.upside.toFixed(0)}%`}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-[11px] text-muted-foreground">{s.note} Outlined cell = base case.</p>
    </ChartFrame>
  );
}

// ---------------------------------------------------------------- historical IV vs price
export function HistoricalValueChart({ r }: { r: ValuationResult }) {
  const c = usePalette();
  const h = r.history, cur = r.summary.currency;
  if (!h.available) {
    return <ChartFrame title="Historical intrinsic value vs market price"><p className="text-sm text-muted-foreground">Not available: {h.reason}</p></ChartFrame>;
  }
  return (
    <ChartFrame title="Historical intrinsic value vs market price" subtitle={h.note}
      table={{ head: ["Fiscal year", "Price", "Graham Number", "DCF (point in time)"], rows: h.rows.map((x) => [x.year, money(x.price, cur), money(x.graham, cur), money(x.dcf, cur)]) }}>
      <div className="h-64">
        <ResponsiveContainer>
          <LineChart data={h.rows} margin={{ left: 4, right: 16, top: 8, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={c.grid} />
            <XAxis dataKey="year" {...axis(c)} />
            <YAxis {...axis(c)} width={56} tickFormatter={(v) => compact(v)} />
            <Tooltip content={({ active, payload, label }) => active && payload?.length ? (
              <TipBox title={`FY ${label}`} rows={payload.map((p) => ({ label: p.name, value: money(p.value as number, cur), color: p.color }))} />) : null} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            <Line dataKey="price" name="Price at fiscal year end" stroke={c.ink} strokeWidth={2} dot={{ r: 4 }} />
            <Line dataKey="dcf" name="DCF (point in time)" stroke={c.s1} strokeWidth={2} dot={{ r: 4 }} connectNulls />
            <Line dataKey="graham" name="Graham Number" stroke={c.s2} strokeWidth={2} dot={{ r: 4 }} connectNulls />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </ChartFrame>
  );
}
