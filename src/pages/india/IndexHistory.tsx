/** The last 40 years of one index for the chosen states: a line chart and the same figures as a table. */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, RotateCw } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { indiaApi, type History, type HistoryPoint, type IndiaIndex } from "@/lib/indiaApi";
import { PlaygroundHttpError } from "@/lib/playgroundApi";

/** Validated categorical colours in fixed order. Some are light on this background, so the table is always shown too. */
const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17"];

const show = (p: Pick<HistoryPoint, "number" | "text">) =>
  p.number === null ? p.text : p.number.toLocaleString("en-IN", { maximumFractionDigits: 2 });

export default function IndexHistory({ index, states, slots, token, onDenied }: {
  index: IndiaIndex;
  states: string[];
  /** Colour position of each state: stays the same when other states are added or removed. */
  slots: Record<string, number>;
  token: string;
  onDenied: () => void;
}) {
  const client = useQueryClient();
  const queryKey = ["india", "history", index.key, states.join(","), token];
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: () => indiaApi.history(token, index.key, states),
    staleTime: Infinity,
    refetchInterval: (q) => (q.state.data?.loading ? 4000 : false),
    retry: false,
  });
  const retry = useMutation({
    mutationFn: () => indiaApi.retry<History>(token, states, index.key),
    onSuccess: (d) => client.setQueryData(queryKey, d),
    onError: (e) => { if (e instanceof PlaygroundHttpError && e.status === 401) onDenied(); },
  });

  if (error) {
    const denied = error instanceof PlaygroundHttpError && error.status === 401;
    return (
      <div className="flex flex-wrap items-center gap-3 text-sm">
        {denied ? "Your session ended." : "The past figures could not be loaded."}
        <Button size="sm" variant="outline" onClick={() => (denied ? onDenied() : refetch())}>Try again</Button>
      </div>
    );
  }
  if (!data) return <Loader2 className="animate-spin text-muted-foreground" aria-label="Loading past figures" />;

  const withData = data.states.filter((s) => s.points.length);
  const names = (status: string) => data.states.filter((s) => s.status === status && !s.points.length).map((s) => s.name).join(", ");
  const byYear = new Map<number, Record<string, HistoryPoint>>();
  for (const s of withData) for (const p of s.points) byYear.set(p.year, { ...byYear.get(p.year), [s.id]: p });
  const years = [...byYear.keys()].sort((a, b) => a - b);
  const rows = years.map((year) => ({
    year, ...Object.fromEntries(Object.entries(byYear.get(year)!).map(([id, p]) => [id, p.number])),
  }));
  const chart = withData.some((s) => s.points.filter((p) => p.number !== null).length > 1);
  const failed = data.states.some((s) => s.status === "failed");

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold">{index.name}, last 40 years</h3>
        <p className="text-xs text-muted-foreground">{index.measure}. Only years with a published figure are shown.</p>
      </div>

      {data.loading && (
        <p role="status" className="flex items-center gap-2 text-sm">
          <Loader2 size={14} className="shrink-0 animate-spin" /> Looking up past figures for {names("loading")}. This is done once and can take a few minutes.
        </p>
      )}
      {failed && (
        <div role="status" className="flex flex-wrap items-center gap-3 text-sm">
          Past figures could not be looked up for {names("failed") || "some states"}.
          <Button size="sm" variant="outline" disabled={retry.isPending} onClick={() => retry.mutate()}>
            <RotateCw size={14} className={retry.isPending ? "animate-spin" : ""} /> Try again
          </Button>
          {retry.error && <span className="text-destructive">{retry.error.message}</span>}
        </div>
      )}
      {names("ready") && <p className="text-sm text-muted-foreground">No published past figures found for {names("ready")}.</p>}

      {chart && (
        <div>
          <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
            {withData.map((s) => (
              <li key={s.id} className="inline-flex items-center gap-1.5">
                <span className="h-0.5 w-4 rounded" style={{ background: COLORS[slots[s.id]] }} />{s.name}
              </li>
            ))}
          </ul>
          <div className="h-64" role="img" aria-label={`Line chart of ${index.name} by year. The same figures are in the table below.`}>
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={rows} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
                <XAxis dataKey="year" type="number" domain={["dataMin", "dataMax"]} allowDecimals={false} tickLine={false}
                  axisLine={{ stroke: "hsl(var(--border))" }} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} tickFormatter={String} />
                <YAxis width={56} domain={["auto", "auto"]} tickLine={false} axisLine={false}
                  tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }}
                  tickFormatter={(v: number) => v.toLocaleString("en-IN", { notation: "compact", maximumFractionDigits: 2 })} />
                <Tooltip
                  cursor={{ stroke: "hsl(var(--muted-foreground))", strokeWidth: 1 }}
                  content={({ active, label }) => {
                    const at = active ? byYear.get(Number(label)) : undefined;
                    if (!at) return null;
                    return (
                      <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-md">
                        <div className="mb-1 font-semibold">{label}</div>
                        {withData.filter((s) => at[s.id]).map((s) => (
                          <div key={s.id} className="flex items-center gap-2">
                            <span className="h-0.5 w-3" style={{ background: COLORS[slots[s.id]] }} />
                            {s.name}<b className="ml-auto pl-3 tabular-nums">{show(at[s.id])}</b>
                          </div>
                        ))}
                      </div>
                    );
                  }}
                />
                {withData.map((s) => (
                  <Line key={s.id} dataKey={s.id} name={s.name} stroke={COLORS[slots[s.id]]} strokeWidth={2} strokeLinecap="round"
                    strokeLinejoin="round" connectNulls isAnimationActive={false}
                    dot={{ r: 4, fill: COLORS[slots[s.id]], stroke: "hsl(var(--card))", strokeWidth: 2 }} activeDot={{ r: 6 }} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {withData.length > 0 && (
        <div className="max-h-72 overflow-auto rounded-xl border bg-background" tabIndex={0} aria-label="Past figures">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-background shadow-[0_1px_0_hsl(var(--border))]">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-semibold">Year</th>
                {withData.map((s) => <th key={s.id} scope="col" className="px-3 py-2 text-right font-semibold">{s.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {[...years].reverse().map((year) => (
                <tr key={year} className="border-t">
                  <th scope="row" className="px-3 py-1.5 text-left font-normal tabular-nums">{year}</th>
                  {withData.map((s) => {
                    const p = byYear.get(year)?.[s.id];
                    return (
                      <td key={s.id} className="px-3 py-1.5 text-right tabular-nums" title={p?.source}>
                        {!p ? <span className="text-muted-foreground">–</span> : p.url ? (
                          <a href={p.url} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2">{show(p)}</a>
                        ) : show(p)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {withData.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Sources: {[...new Set(withData.flatMap((s) => s.points.map((p) => p.source)))].join("; ")}. Collected by AI, so check a figure before relying on it.
        </p>
      )}
    </div>
  );
}
