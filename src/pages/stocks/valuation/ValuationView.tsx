/**
 * Intrinsic value analysis page (/stocks/valuation): pick a stock, follow the analysis, read the report,
 * edit scenarios, revisit saved analyses, compare several and export a PDF.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check, CircleAlert, Columns3, Download, Gauge, Loader2, NotebookPen, RefreshCw, Search, Trash2, X,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { stocksApi, type Market, type SearchResult } from "@/lib/stocksApi";
import {
  isRunning, valuationApi, type AnalysisDetail, type AnalysisSummary, type CompareRow, type Overrides, type Profile, type ValuationResult,
} from "@/lib/valuationApi";
import { MARKET_META, ago, duration, money, pct, signCls, when } from "../format";
import { Card, CardHead, EmptyState, Meter, Pill, cx } from "../ui";
import ValuationReport, { ClassBadge, fp } from "./ValuationReport";
import { ChartFrame, usePalette } from "./ValuationCharts";

const EXCHANGES: Record<Market, string> = { US: "NYSE · NASDAQ", CA: "TSX · TSX Venture", IN: "NSE · BSE" };

export default function ValuationView({ token, market }: { token: string; market: Market }) {
  const [list, setList] = useState<AnalysisSummary[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [detail, setDetail] = useState<AnalysisDetail | null>(null);
  const [preview, setPreview] = useState<ValuationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [recalcBusy, setRecalcBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [compareIds, setCompareIds] = useState<number[]>([]);
  const [comparing, setComparing] = useState(false);

  const loadList = useCallback(async () => {
    const l = await valuationApi.list(token).catch(() => [] as AnalysisSummary[]);
    setList(l);
    return l;
  }, [token]);

  useEffect(() => { loadList(); }, [loadList]);

  const open = useCallback(async (id: number) => {
    setSelected(id);
    setPreview(null);
    setComparing(false);
    try {
      setDetail(await valuationApi.get(token, id));
    } catch (e) {
      setNotice((e as Error).message);
    }
  }, [token]);

  // poll while the analysis (or its narrative) is being produced
  const polling = !!detail && (isRunning(detail) || detail.narrative?.status === "running");
  useEffect(() => {
    if (!polling || !detail) return;
    const id = detail.id;
    const t = setInterval(async () => {
      try {
        const d = await valuationApi.get(token, id);
        setDetail((cur) => (cur && cur.id === id ? d : cur));
        if (!isRunning(d) && d.narrative?.status !== "running") loadList();
      } catch { /* keep polling */ }
    }, 1200);
    return () => clearInterval(t);
  }, [polling, detail?.id, token, loadList]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async (symbol: string, mkt: Market) => {
    setBusy(true);
    setNotice("");
    try {
      const d = await valuationApi.start(token, { symbol, market: mkt });
      setSelected(d.id);
      setDetail(d);
      setPreview(null);
      setComparing(false);
      loadList();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const refresh = async () => {
    if (!detail) return;
    setBusy(true);
    try {
      const d = await valuationApi.refresh(token, detail.id);
      setSelected(d.id);
      setDetail(d);
      setPreview(null);
      loadList();
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const recalc = async (o: Overrides, save: boolean) => {
    if (!detail) return;
    setRecalcBusy(true);
    setNotice("");
    try {
      const res = await valuationApi.recalculate(token, detail.id, o, save);
      if (save) {
        setPreview(null);
        setDetail(await valuationApi.get(token, detail.id));
        loadList();
      } else {
        setPreview(res.result);
      }
    } catch (e) {
      setNotice((e as Error).message);
    } finally {
      setRecalcBusy(false);
    }
  };

  const narrative = async () => {
    if (!detail) return;
    try {
      setDetail(await valuationApi.narrative(token, detail.id));
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  const remove = async (id: number) => {
    if (!confirm("Delete this saved analysis?")) return;
    try {
      await valuationApi.remove(token, id);
      setCompareIds((c) => c.filter((x) => x !== id));
      if (selected === id) { setSelected(null); setDetail(null); setPreview(null); }
      loadList();
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  const pdf = async () => {
    if (!detail) return;
    try {
      await valuationApi.pdf(token, detail.id, `${detail.symbol}-intrinsic-value-${(detail.finished_at || detail.created_at).slice(0, 10)}.pdf`);
    } catch (e) {
      setNotice((e as Error).message);
    }
  };

  const toggleCompare = (id: number) =>
    setCompareIds((c) => (c.includes(id) ? c.filter((x) => x !== id) : c.length >= 5 ? c : [...c, id]));

  const result = preview ?? detail?.result ?? null;

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-5 px-3 py-5 sm:px-5 lg:flex-row">
      <aside className="w-full shrink-0 lg:w-72">
        <div className="space-y-3 lg:sticky lg:top-[7.5rem]">
          <SavedList list={list} selected={selected} compareIds={compareIds} onOpen={open} onDelete={remove} onToggleCompare={toggleCompare}
            onCompare={() => { setComparing(true); setSelected(null); setDetail(null); }} />
        </div>
      </aside>

      <main className="min-w-0 flex-1 space-y-4">
        <Picker token={token} market={market} busy={busy} onAnalyse={start} />
        {notice && (
          <div className="flex items-start gap-2 rounded-lg border border-border bg-card px-4 py-2.5 text-sm">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /> <span className="flex-1">{notice}</span>
            <button onClick={() => setNotice("")} aria-label="Dismiss"><X className="h-4 w-4 text-muted-foreground" /></button>
          </div>
        )}

        {comparing ? (
          <CompareView token={token} ids={compareIds} onOpen={open} />
        ) : !detail ? (
          <EmptyState icon={<Gauge className="h-5 w-5" />} title="Intrinsic value analysis">
            Search a stock listed on the {EXCHANGES[market]} and press <b>Analyse</b>. The app reads up to five years of statements,
            prices, dividends, analyst estimates and industry peers, values the company with the models that suit it (discounted cash
            flow, discounted earnings, Graham Number, dividend discount, relative multiples, owner earnings, residual income), and
            explains every number. Saved analyses appear on the left.
          </EmptyState>
        ) : (
          <>
            <AnalysisToolbar d={detail} busy={busy} onRefresh={refresh} onPdf={pdf} token={token}
              onSaved={(notes) => { setDetail((cur) => (cur ? { ...cur, notes } : cur)); loadList(); }} />
            {(isRunning(detail) || detail.status === "failed") && <Progress d={detail} />}
            {result && detail.status === "completed" && (
              <ValuationReport a={detail} r={result} preview={!!preview} recalcBusy={recalcBusy} onRecalc={recalc}
                onDiscardPreview={() => setPreview(null)} onNarrative={narrative} />
            )}
          </>
        )}
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- picker
function Picker({ token, market, busy, onAnalyse }: { token: string; market: Market; busy: boolean; onAnalyse: (symbol: string, m: Market) => void }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [picked, setPicked] = useState<SearchResult | null>(null);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileState, setProfileState] = useState<"" | "loading" | "error">("");
  const seq = useRef(0);

  useEffect(() => { setQ(""); setPicked(null); setResults([]); setProfile(null); }, [market]);

  useEffect(() => {
    if (picked && q === `${picked.symbol} — ${picked.name}`) return;
    const query = q.trim();
    if (!query) { setResults([]); return; }
    const id = ++seq.current;
    setLoading(true);
    const t = setTimeout(() => {
      stocksApi.search(token, query, market)
        .then((r) => { if (id === seq.current) { setResults(r); setActive(0); setOpen(true); } })
        .catch(() => { if (id === seq.current) setResults([]); })
        .finally(() => { if (id === seq.current) setLoading(false); });
    }, 300);
    return () => clearTimeout(t);
  }, [q, token, market, picked]);

  // auto-detect exchange, sector, industry and currency for the chosen stock
  useEffect(() => {
    setProfile(null);
    if (!picked) return;
    let live = true;
    setProfileState("loading");
    valuationApi.profile(token, picked.symbol, market)
      .then((p) => { if (live) { setProfile(p); setProfileState(""); } })
      .catch(() => live && setProfileState("error"));
    return () => { live = false; };
  }, [picked, token, market]);

  const choose = (r: SearchResult) => { setPicked(r); setQ(`${r.symbol} — ${r.name}`); setOpen(false); };
  const symbol = picked?.symbol || results[active]?.symbol || "";
  const field = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20";

  return (
    <Card>
      <form className="p-3 sm:p-4" onSubmit={(e) => { e.preventDefault(); if (symbol) onAnalyse(symbol, market); }}>
        <div className="flex flex-col gap-2 sm:flex-row">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setPicked(null); }}
              onFocus={() => results.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
              onKeyDown={(e) => {
                if (!open || !results.length) return;
                if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
                else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
                else if (e.key === "Enter" && !picked) { e.preventDefault(); choose(results[active]); }
                else if (e.key === "Escape") setOpen(false);
              }}
              placeholder={`Search ${MARKET_META[market].label} stocks (${EXCHANGES[market]}) by name or ticker`}
              className={cx(field, "pl-9 pr-9")} role="combobox" aria-expanded={open} aria-autocomplete="list" aria-label="Stock" />
            {loading && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-muted-foreground" />}
            {open && results.length > 0 && (
              <ul role="listbox" className="absolute z-40 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-border bg-popover py-1 text-sm shadow-lg">
                {results.map((r, i) => (
                  <li key={r.symbol} role="option" aria-selected={i === active}>
                    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(r)}
                      className={cx("flex w-full items-baseline gap-2 px-3 py-1.5 text-left", i === active ? "bg-muted" : "hover:bg-muted/60")}>
                      <span className="w-28 shrink-0 font-medium">{r.symbol}</span>
                      <span className="truncate">{r.name}</span>
                      <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">{r.exchange}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {open && !loading && q.trim() && !results.length && (
              <div className="absolute z-40 mt-1 w-full rounded-lg border border-border bg-popover px-3 py-2 text-sm text-muted-foreground shadow-lg">
                No {MARKET_META[market].label} listing matches “{q.trim()}”.
              </div>
            )}
          </div>
          <button disabled={busy || !symbol}
            className="flex h-10 shrink-0 items-center justify-center gap-2 rounded-lg bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-sm hover:opacity-90 disabled:opacity-50">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gauge className="h-4 w-4" />} Analyse stock
          </button>
        </div>
        {picked && (
          <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
            {profileState === "loading" && <span className="flex items-center gap-1 text-muted-foreground"><Loader2 className="h-3 w-3 animate-spin" /> Detecting exchange, sector and currency…</span>}
            {profileState === "error" && <span className="text-muted-foreground">Company details unavailable; the analysis will still try.</span>}
            {profile && (
              <>
                <span className="font-medium">{profile.name}</span>
                <Pill>{profile.exchange}</Pill>
                {profile.sector && <Pill>{profile.sector}</Pill>}
                {profile.industry && <Pill>{profile.industry}</Pill>}
                <Pill>{profile.currency}{profile.financial_currency && profile.financial_currency !== profile.currency ? ` · reports in ${profile.financial_currency}` : ""}</Pill>
                {profile.price !== null && <Pill tone="info">{money(profile.price, profile.currency)}</Pill>}
                {profile.quote_type && profile.quote_type !== "EQUITY" && <Pill tone="warn">{profile.quote_type}: valuation models are built for operating companies</Pill>}
              </>
            )}
          </div>
        )}
      </form>
    </Card>
  );
}

// ---------------------------------------------------------------- progress
function Progress({ d }: { d: AnalysisDetail }) {
  const failed = d.status === "failed";
  return (
    <Card>
      <CardHead title={failed ? `Analysis of ${d.symbol} failed` : `Analysing ${d.symbol}…`}
        subtitle={failed ? d.error : `${d.progress}% · started ${ago(d.created_at)}`} />
      <div className="space-y-3 p-4">
        {!failed && <Meter value={d.progress} />}
        <ol className="space-y-1.5 text-sm">
          {d.stages.map((s) => (
            <li key={s.id} className="flex items-start gap-2.5">
              <span className="mt-0.5">
                {s.status === "done" ? <Check className="h-4 w-4 text-emerald-600" />
                  : s.status === "running" ? <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    : s.status === "failed" ? <X className="h-4 w-4 text-red-600" />
                      : <span className="block h-4 w-4 rounded-full border border-border" />}
              </span>
              <span className={cx("flex-1", s.status === "pending" && "text-muted-foreground")}>
                {s.label}
                {s.detail && <span className="block text-xs text-muted-foreground">{s.detail}</span>}
              </span>
              {s.started_at && <span className="text-xs tabular-nums text-muted-foreground">{duration(s.started_at, s.finished_at)}</span>}
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- toolbar (refresh / pdf / notes)
function AnalysisToolbar({ d, busy, onRefresh, onPdf, token, onSaved }: {
  d: AnalysisDetail; busy: boolean; onRefresh: () => void; onPdf: () => Promise<void>; token: string; onSaved: (notes: string) => void;
}) {
  const [notes, setNotes] = useState(d.notes);
  const [editing, setEditing] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  useEffect(() => { setNotes(d.notes); setEditing(false); }, [d.id, d.notes]);
  const btn = "flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-50";
  const done = d.status === "completed";
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Analysis #{d.id} · {when(d.finished_at || d.created_at)}{d.customised ? " · your assumptions" : ""}</span>
        <span className="ml-auto flex flex-wrap gap-2">
          <button className={btn} onClick={() => setEditing((e) => !e)}><NotebookPen className="h-3.5 w-3.5" /> Notes</button>
          <button className={btn} onClick={onRefresh} disabled={busy || isRunning(d)} title="Fetch the latest data and run a new analysis">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />} Refresh data
          </button>
          <button className={btn} disabled={!done || pdfBusy} onClick={async () => { setPdfBusy(true); try { await onPdf(); } finally { setPdfBusy(false); } }}>
            {pdfBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} PDF
          </button>
        </span>
      </div>
      {(editing || d.notes) && (
        <div className="rounded-lg border border-border bg-card p-3">
          {editing ? (
            <>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={4000} placeholder="Your notes on this analysis"
                className="w-full rounded-md border border-input bg-background p-2 text-sm outline-none focus:border-primary" />
              <div className="mt-2 flex justify-end gap-2">
                <button className={btn} onClick={() => { setNotes(d.notes); setEditing(false); }}>Cancel</button>
                <button className="h-8 rounded-lg bg-primary px-3 text-xs font-semibold text-primary-foreground"
                  onClick={async () => { await valuationApi.notes(token, d.id, notes); setEditing(false); onSaved(notes); }}>Save notes</button>
              </div>
            </>
          ) : <p className="whitespace-pre-wrap text-sm">{d.notes}</p>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- saved analyses
function SavedList({ list, selected, compareIds, onOpen, onDelete, onToggleCompare, onCompare }: {
  list: AnalysisSummary[]; selected: number | null; compareIds: number[];
  onOpen: (id: number) => void; onDelete: (id: number) => void; onToggleCompare: (id: number) => void; onCompare: () => void;
}) {
  const [filter, setFilter] = useState("");
  const shown = useMemo(() => {
    const f = filter.trim().toUpperCase();
    return f ? list.filter((a) => a.symbol.includes(f) || a.name.toUpperCase().includes(f)) : list;
  }, [list, filter]);
  return (
    <Card>
      <CardHead title="Saved analyses" subtitle={`${list.length} saved · tick 2–5 to compare`}
        actions={compareIds.length >= 2 ? (
          <button onClick={onCompare} className="flex h-7 items-center gap-1 rounded-md bg-primary px-2 text-xs font-semibold text-primary-foreground">
            <Columns3 className="h-3.5 w-3.5" /> Compare {compareIds.length}
          </button>
        ) : undefined} />
      {list.length > 6 && (
        <div className="border-b border-border p-2">
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter" aria-label="Filter saved analyses"
            className="h-8 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus:border-primary" />
        </div>
      )}
      <ul className="stocks-scroll max-h-[60vh] divide-y divide-border overflow-y-auto">
        {shown.map((a) => (
          <li key={a.id} className={cx("group flex items-start gap-2 px-3 py-2.5", selected === a.id && "bg-muted/60")}>
            <input type="checkbox" className="mt-1 h-3.5 w-3.5 accent-[hsl(var(--primary))]" aria-label={`Compare ${a.symbol}`}
              disabled={a.status !== "completed"} checked={compareIds.includes(a.id)} onChange={() => onToggleCompare(a.id)} />
            <button onClick={() => onOpen(a.id)} className="min-w-0 flex-1 text-left">
              <div className="flex items-center gap-1.5">
                <span className="text-sm font-semibold">{a.symbol}</span>
                <span className="text-[10px]">{MARKET_META[a.market]?.flag}</span>
                {isRunning(a) ? <Pill tone="info"><Loader2 className="h-3 w-3 animate-spin" />{a.progress}%</Pill>
                  : a.status === "failed" ? <Pill tone="bad">Failed</Pill>
                    : <ClassBadge id={a.classification} />}
              </div>
              <div className="truncate text-xs text-muted-foreground">{a.name}</div>
              {a.status === "completed" && (
                <div className="mt-0.5 flex gap-2 text-[11px] tabular-nums">
                  <span>IV {money(a.intrinsic_value, a.currency)}</span>
                  <span className={signCls(a.upside_pct)}>{pct(a.upside_pct, 0)}</span>
                  <span className="ml-auto text-muted-foreground">{ago(a.finished_at || a.created_at)}</span>
                </div>
              )}
            </button>
            <button onClick={() => onDelete(a.id)} disabled={isRunning(a)} aria-label={`Delete ${a.symbol} analysis`}
              className="opacity-60 hover:text-red-600 hover:opacity-100 disabled:opacity-20 lg:opacity-0 lg:group-hover:opacity-60">
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </li>
        ))}
        {!shown.length && <li className="px-3 py-4 text-sm text-muted-foreground">{list.length ? "No match." : "No analyses yet."}</li>}
      </ul>
    </Card>
  );
}

// ---------------------------------------------------------------- compare
function CompareView({ token, ids, onOpen }: { token: string; ids: number[]; onOpen: (id: number) => void }) {
  const [rows, setRows] = useState<CompareRow[] | null>(null);
  const [error, setError] = useState("");
  const c = usePalette();
  useEffect(() => {
    setRows(null);
    valuationApi.compare(token, ids).then(setRows).catch((e) => setError((e as Error).message));
  }, [token, ids]);
  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!rows) return <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Loading comparison…</p>;
  const currencies = new Set(rows.map((r) => r.currency));
  // Upside is comparable across currencies; absolute values are not.
  const chart = rows.map((r) => ({ name: r.symbol, upside: r.upside_pct, mos: r.margin_of_safety_pct }));
  const metric: [string, string, (v: number | null) => string][] = [
    ["pe", "P/E", (v) => (v === null ? "—" : `${v.toFixed(1)}×`)], ["revenue_cagr", "Revenue CAGR", (v) => fp(v)],
    ["eps_cagr", "EPS CAGR", (v) => fp(v)], ["roe", "ROE", (v) => fp(v)], ["roic", "ROIC", (v) => fp(v)],
    ["fcf_margin", "FCF margin", (v) => fp(v)], ["net_margin", "Net margin", (v) => fp(v)], ["wacc", "WACC", (v) => (v === null ? "—" : `${v.toFixed(2)}%`)],
    ["dividend_yield", "Dividend yield", (v) => fp(v, 2)],
  ];
  return (
    <div className="space-y-4">
      <ChartFrame title="Upside to intrinsic value" subtitle={currencies.size > 1 ? "Different currencies: compared on percentage upside, not on price" : "Base-case intrinsic value vs current price"}
        table={{ head: ["Stock", "Upside", "Margin of safety"], rows: rows.map((r) => [r.symbol, pct(r.upside_pct, 1), r.margin_of_safety_pct === null ? "—" : `${r.margin_of_safety_pct.toFixed(1)}%`]) }}>
        <div className="h-64">
          <ResponsiveContainer>
            <BarChart data={chart} margin={{ left: 0, right: 8, top: 8, bottom: 0 }} barGap={2}>
              <CartesianGrid vertical={false} stroke={c.grid} />
              <XAxis dataKey="name" stroke={c.axis} fontSize={11} tickLine={false} axisLine={false} />
              <YAxis stroke={c.axis} fontSize={11} tickLine={false} axisLine={false} tickFormatter={(v) => `${v}%`} />
              <Tooltip formatter={(v: number, n) => [`${v?.toFixed(1)}%`, n === "upside" ? "Upside" : "Margin of safety"]}
                contentStyle={{ background: "hsl(var(--popover))", border: "1px solid hsl(var(--border))", borderRadius: 8, fontSize: 12 }} />
              <Legend formatter={(v) => (v === "upside" ? "Upside (IV vs price)" : "Margin of safety")} wrapperStyle={{ fontSize: 11 }} />
              <Bar dataKey="upside" fill={c.s1} radius={[4, 4, 0, 0]} maxBarSize={28} />
              <Bar dataKey="mos" fill={c.s2} radius={[4, 4, 0, 0]} maxBarSize={28} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartFrame>
      <Card>
        <CardHead title="Side by side" subtitle="Saved analyses; open one for its full report" />
        <div className="stocks-scroll overflow-x-auto">
          <table className="w-full min-w-[720px] text-xs tabular-nums">
            <thead>
              <tr className="border-b border-border">
                <th className="px-4 py-2 text-left font-medium text-muted-foreground" />
                {rows.map((r) => (
                  <th key={r.id} className="px-3 py-2 text-right">
                    <button onClick={() => onOpen(r.id)} className="font-semibold text-primary hover:underline">{r.symbol}</button>
                    <div className="truncate text-[11px] font-normal text-muted-foreground">{r.name}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {([
                ["Classification", (r: CompareRow) => <ClassBadge id={r.classification} />],
                ["Valued as", (r: CompareRow) => r.company_type],
                ["Price", (r: CompareRow) => money(r.price, r.currency)],
                ["Intrinsic value", (r: CompareRow) => <b>{money(r.intrinsic_value, r.currency)}</b>],
                ["Bear – bull", (r: CompareRow) => `${money(r.bear_value, r.currency)} – ${money(r.bull_value, r.currency)}`],
                ["Upside", (r: CompareRow) => <span className={signCls(r.upside_pct)}>{pct(r.upside_pct, 1)}</span>],
                ["Entry price", (r: CompareRow) => money(r.entry_price, r.currency)],
                ["Confidence", (r: CompareRow) => (r.confidence === null ? "—" : `${r.confidence}/100`)],
                ...metric.map(([k, l, f]) => [l, (r: CompareRow) => f(r.metrics[k] ?? null)] as const),
                ["Analysed", (r: CompareRow) => when(r.finished_at)],
              ] as const).map(([label, cell]) => (
                <tr key={label} className="border-b border-border/50">
                  <td className="px-4 py-1.5 text-muted-foreground">{label}</td>
                  {rows.map((r) => <td key={r.id} className="px-3 py-1.5 text-right">{cell(r)}</td>)}
                </tr>
              ))}
              <tr className="border-b border-border/50 align-top">
                <td className="px-4 py-1.5 text-muted-foreground">Models used</td>
                {rows.map((r) => (
                  <td key={r.id} className="px-3 py-1.5 text-right">
                    {r.methods.filter((m) => m.weight > 0).map((m) => (
                      <div key={m.id} className="whitespace-nowrap">{m.label}: {money(m.value, r.currency)} <span className="text-muted-foreground">({(m.weight * 100).toFixed(0)}%)</span></div>
                    ))}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
