import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, XCircle } from "lucide-react";
import { chronicleApi } from "@/lib/chronicleApi";

function Flag({ ok, label, hint }: { ok: boolean; label: string; hint?: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-muted/50 p-3 text-sm">
      {ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 text-emerald-600" /> : <XCircle className="mt-0.5 h-4 w-4 text-muted-foreground" />}
      <div>
        <p className="font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
    </div>
  );
}

/** What is configured, which model each task uses right now, the queue, and 30-day costs. */
export default function StatusPanel() {
  const { data: s } = useQuery({ queryKey: ["chronicle-status"], queryFn: chronicleApi.status, refetchInterval: 20_000 });
  if (!s) return null;
  return (
    <div className="space-y-8">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Flag ok={s.s3} label="S3 storage" hint={s.s3 ? "Files go to your bucket" : "Set CHRONICLE_S3_* in the backend env file — file uploads are refused until then"} />
        <Flag ok={s.ollama} label="Ollama" hint={s.ollama ? "Reachable" : "CHRONICLE_OLLAMA_URL not set or not reachable — cloud models are used"} />
        <Flag ok={s.embeddings.available} label="Embeddings" hint={s.embeddings.model} />
        <Flag ok={s.pgvector} label="pgvector" hint={s.pgvector ? "Vector search runs in Postgres" : "Using the in-process fallback (fine for small archives)"} />
        <Flag ok={s.search.tavily || s.search.brave || s.search.claude_web} label="Web search"
              hint={[s.search.tavily && "Tavily", s.search.brave && "Brave", s.search.claude_web && "Claude web search"].filter(Boolean).join(", ") || "None — fact-checks rely on Wikipedia only"} />
        <Flag ok={s.search.google_factcheck} label="Google Fact Check" hint="Free API key: CHRONICLE_GOOGLE_FACTCHECK_KEY" />
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-border bg-card p-5">
          <h3 className="mb-3 font-semibold">Model used for each task</h3>
          <table className="w-full text-sm">
            <tbody>
              {Object.entries(s.tasks).map(([task, model]) => (
                <tr key={task} className="border-t border-border first:border-0">
                  <td className="py-1.5 pr-4 text-muted-foreground">{task.replace(/_/g, " ")}</td>
                  <td className="py-1.5 font-mono text-xs">{model ?? <span className="text-destructive">none available</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted-foreground">Edit chronicle/config/chronicle.yaml to change tiers. Keys: admin panel → AI.</p>
        </div>

        <div className="rounded-2xl border border-border bg-card p-5">
          <h3 className="mb-1 font-semibold">AI cost, last 30 days</h3>
          <p className="mb-3 font-display text-3xl font-bold">${s.cost_30d.toFixed(2)}</p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr><th className="py-1">Model</th><th>Calls</th><th>Tokens in / out (cached)</th><th className="text-right">Cost</th></tr>
            </thead>
            <tbody>
              {s.cost_by_model.map((r) => (
                <tr key={`${r.provider}-${r.model}`} className="border-t border-border">
                  <td className="py-1.5 font-mono text-xs">{r.model}</td>
                  <td>{r.n}</td>
                  <td className="text-xs">{(r.tin ?? 0).toLocaleString()} / {(r.tout ?? 0).toLocaleString()} ({(r.cached ?? 0).toLocaleString()})</td>
                  <td className="text-right">${(r.cost ?? 0).toFixed(3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 flex flex-wrap gap-2">
            {s.cost_by_task.map((t) => (
              <span key={t.task} className="rounded-full bg-muted px-2.5 py-1 text-xs">{t.task}: ${(t.cost ?? 0).toFixed(3)}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-card p-5">
        <h3 className="mb-2 font-semibold">Queue ({s.executor} executor)</h3>
        <p className="text-sm text-muted-foreground">
          {Object.entries(s.queue).map(([k, v]) => `${k}: ${v}`).join(" · ") || "empty"}
        </p>
        {!!s.failed_jobs.length && (
          <div className="mt-3 space-y-1">
            {s.failed_jobs.map((j) => (
              <p key={j.id} className="text-xs text-destructive">#{j.id} {j.kind}{j.event ? ` (${j.event})` : ""}: {j.error}</p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
