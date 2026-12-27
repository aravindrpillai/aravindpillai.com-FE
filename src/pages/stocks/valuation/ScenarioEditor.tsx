import { useEffect, useMemo, useState } from "react";
import { Loader2, RotateCcw, Save, Calculator } from "lucide-react";
import type { AssumptionKey, Assumptions, Overrides, ScenarioId, ValuationResult } from "@/lib/valuationApi";
import { money } from "../format";
import { Card, CardHead, Pill, cx } from "../ui";

const SC: { id: ScenarioId; label: string; tone: string }[] = [
  { id: "bear", label: "Bear", tone: "text-orange-700 dark:text-orange-300" },
  { id: "base", label: "Base", tone: "text-blue-700 dark:text-blue-300" },
  { id: "bull", label: "Bull", tone: "text-emerald-700 dark:text-emerald-300" },
];

type Draft = Record<ScenarioId, Record<AssumptionKey, string>>;

const toDraft = (s: Record<ScenarioId, Assumptions>): Draft =>
  Object.fromEntries(SC.map(({ id }) => [id, Object.fromEntries(Object.entries(s[id]).map(([k, v]) => [k, String(v)]))])) as Draft;

/** Edit the bear / base / bull assumptions; "Recalculate" previews, "Save" stores them with the analysis. */
export default function ScenarioEditor({ r, busy, onRun }: {
  r: ValuationResult; busy: boolean;
  onRun: (overrides: Overrides, save: boolean) => void;
}) {
  const a = r.assumptions;
  const [draft, setDraft] = useState<Draft>(() => toDraft(a.scenarios));
  const [mos, setMos] = useState(String(r.summary.margin_of_safety_setting));
  useEffect(() => { setDraft(toDraft(a.scenarios)); setMos(String(r.summary.margin_of_safety_setting)); }, [a.scenarios, r.summary.margin_of_safety_setting]);

  const overrides = useMemo<Overrides>(() => {
    const out: Overrides = { scenarios: {}, margin_of_safety: Number(mos) };
    for (const { id } of SC) {
      const diff: Partial<Assumptions> = {};
      for (const k of Object.keys(a.fields) as AssumptionKey[]) {
        const v = Number(draft[id][k]);
        if (draft[id][k] !== "" && !Number.isNaN(v) && v !== a.defaults[id][k]) diff[k] = v;
      }
      if (Object.keys(diff).length) out.scenarios![id] = diff;
    }
    return out;
  }, [draft, mos, a]);
  const dirty = SC.some(({ id }) => (Object.keys(a.fields) as AssumptionKey[]).some((k) => Number(draft[id][k]) !== a.scenarios[id][k]))
    || Number(mos) !== r.summary.margin_of_safety_setting;

  const field = "h-8 w-full rounded-md border border-input bg-background px-2 text-right text-sm tabular-nums outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";
  return (
    <Card>
      <CardHead title="Scenario assumptions" subtitle="Change any input and recalculate. Values are percent unless noted; defaults come from the company's history and analyst estimates."
        actions={<>
          <button disabled={busy} onClick={() => { setDraft(toDraft(a.defaults)); setMos("25"); onRun({}, false); }}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-50">
            <RotateCcw className="h-3.5 w-3.5" /> Defaults
          </button>
          <button disabled={busy} onClick={() => onRun(overrides, false)}
            className="flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium hover:bg-muted disabled:opacity-50">
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Calculator className="h-3.5 w-3.5" />} Recalculate
          </button>
          <button disabled={busy} onClick={() => onRun(overrides, true)}
            className="flex h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-xs font-semibold text-primary-foreground hover:opacity-90 disabled:opacity-50">
            <Save className="h-3.5 w-3.5" /> Save
          </button>
        </>} />
      <div className="stocks-scroll overflow-x-auto p-3 sm:p-4">
        <table className="w-full min-w-[640px] text-sm">
          <thead>
            <tr className="text-[11px] uppercase tracking-wide text-muted-foreground">
              <th className="pb-2 text-left font-medium">Assumption</th>
              {SC.map((s) => <th key={s.id} className={cx("w-28 pb-2 text-right font-semibold", s.tone)}>{s.label}</th>)}
              <th className="pb-2 pl-4 text-left font-medium">How the base case was set</th>
            </tr>
          </thead>
          <tbody>
            {(Object.keys(a.fields) as AssumptionKey[]).map((k) => (
              <tr key={k} className="border-t border-border/60 align-top">
                <td className="py-1.5 pr-2">
                  <div className="font-medium">{a.fields[k].label}</div>
                  <div className="text-[11px] text-muted-foreground">{a.fields[k].unit} · {a.fields[k].min}…{a.fields[k].max}</div>
                </td>
                {SC.map((s) => {
                  const changed = Number(draft[s.id][k]) !== a.defaults[s.id][k];
                  return (
                    <td key={s.id} className="py-1.5 pl-2">
                      <input inputMode="decimal" aria-label={`${s.label} ${a.fields[k].label}`} value={draft[s.id][k]}
                        onChange={(e) => setDraft((d) => ({ ...d, [s.id]: { ...d[s.id], [k]: e.target.value } }))}
                        className={cx(field, changed && "border-primary/60 bg-primary/5")} />
                    </td>
                  );
                })}
                <td className="py-1.5 pl-4 text-xs text-muted-foreground">{a.rationale[k]}</td>
              </tr>
            ))}
            <tr className="border-t border-border/60">
              <td className="py-1.5 pr-2"><div className="font-medium">Margin of safety for the entry price</div><div className="text-[11px] text-muted-foreground">% below intrinsic value</div></td>
              <td />
              <td className="py-1.5 pl-2"><input inputMode="decimal" value={mos} onChange={(e) => setMos(e.target.value)} className={field} aria-label="Margin of safety" /></td>
              <td />
              <td className="py-1.5 pl-4 text-xs text-muted-foreground">
                Entry price at this margin: <b className="text-foreground">{money(r.summary.intrinsic_value !== null && !Number.isNaN(Number(mos)) ? r.summary.intrinsic_value * (1 - Number(mos) / 100) : null, r.summary.currency)}</b>
              </td>
            </tr>
          </tbody>
        </table>
        <div className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
          {SC.map((s) => <p key={s.id}><b className={s.tone}>{s.label}:</b> {a.descriptions[s.id]}</p>)}
        </div>
        <p className="mt-2 text-[11px] text-muted-foreground">{a.weights_note}</p>
        {dirty && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300">Unsaved changes: press Recalculate to preview or Save to keep them.</p>}
        {a.warnings.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">{a.warnings.map((w) => <Pill key={w} tone="warn">{w}</Pill>)}</div>
        )}
      </div>
    </Card>
  );
}
