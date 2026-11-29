import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, ChevronDown, Circle, Clock, Loader2, Minus, X } from "lucide-react";
import { Progress } from "@/components/ui/progress";
import { chronicleApi, type Activity, type ActivityJob, type ActivityStep } from "@/lib/chronicleApi";

const JOB_LABEL: Record<string, string> = {
  ingest: "New material", dossier: "Dossier update", research: "Web research", recheck: "Re-check",
};

function duration(seconds: number): string {
  if (seconds < 60) return `${seconds} s`;
  const m = Math.round(seconds / 60);
  return m < 60 ? `${m} min` : `${Math.round(m / 60)} h`;
}

function StepIcon({ state }: { state: ActivityStep["state"] }) {
  const cls = "h-4 w-4 shrink-0";
  if (state === "done") return <Check className={`${cls} text-emerald-600`} />;
  if (state === "active") return <Loader2 className={`${cls} animate-spin text-primary`} />;
  if (state === "failed") return <X className={`${cls} text-destructive`} />;
  if (state === "skipped") return <Minus className={`${cls} text-muted-foreground/50`} />;
  return <Circle className={`${cls} text-muted-foreground/40`} />;
}

/** One sentence: what this job is doing, or what it is waiting for. */
function statusText(job: ActivityJob): string {
  if (job.status === "done") return "Finished";
  if (job.status === "failed") return `Failed${job.error ? `: ${job.error}` : ""}`;
  if (job.status === "running") {
    if (job.interrupted) return "Interrupted: the server stopped responding. It is retried automatically, or start it again now.";
    return job.stage ? `${job.stage}…` : "Starting…";
  }
  const retry = job.error ? `Last try: ${job.error}. ` : "";
  if (job.starts_in > 0) return `${retry}Starts in ${duration(job.starts_in)}${job.kind === "dossier" && !retry ? " (waiting for more material first)" : ""}`;
  if (job.ahead > 0) return `${retry}Waiting: ${job.ahead} job${job.ahead > 1 ? "s" : ""} ahead`;
  return `${retry}${job.waiting_for > 60 ? `Waiting for a worker (${duration(job.waiting_for)})` : "About to start"}`;
}

function JobCard({ job }: { job: ActivityJob }) {
  const [open, setOpen] = useState(job.status !== "done");
  const logRef = useRef<HTMLDivElement>(null);
  const lines = job.log ?? [];
  const last = lines[lines.length - 1]?.t;
  useEffect(() => {
    if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [last, open]);
  const bad = job.status === "failed" || job.interrupted;
  const live = job.status === "running" && !job.interrupted;

  return (
    <div className="p-4">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-start gap-3 text-left">
        {bad ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
          : live ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-primary" />
          : job.status === "done" ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
          : <Clock className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {JOB_LABEL[job.kind] ?? job.kind}{job.title ? `: ${job.title}` : ""}
          </span>
          <span aria-live="polite" className={`block break-words text-xs ${bad ? "text-destructive" : "text-muted-foreground"}`}>{statusText(job)}</span>
        </span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {live && <Progress value={job.progress} className="mt-3 h-1" />}
      {open && (
        <div className="mt-4 grid gap-5 md:grid-cols-[220px_1fr]">
          <ol className="space-y-2">
            {job.steps.map((s) => (
              <li key={s.key} className={`flex items-center gap-2 text-xs ${
                s.state === "active" ? "font-semibold" : s.state === "waiting" || s.state === "skipped" ? "text-muted-foreground" : ""}`}>
                <StepIcon state={s.state} /> {s.label}
                {s.state === "skipped" && <span className="text-muted-foreground/70">(not needed)</span>}
              </li>
            ))}
          </ol>
          {!!lines.length && (
            <div ref={logRef} className="max-h-56 overflow-y-auto rounded-lg bg-background p-3 text-xs leading-5">
              {lines.map((l, i) => (
                <p key={i} className={`flex gap-3 ${l.level === "error" ? "text-destructive" : l.level === "warn" ? "text-amber-600" : "text-muted-foreground"}`}>
                  <span className="shrink-0 tabular-nums opacity-60">
                    {new Date(l.t).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                  </span>
                  <span className="min-w-0 break-words">{l.msg}</span>
                </p>
              ))}
            </div>
          )}
          {job.item_id && job.kind === "ingest" && (
            <Link to={`/chronicle/item/${job.item_id}`} className="text-xs text-primary hover:underline">Open this item</Link>
          )}
          {job.event_slug && (
            <Link to={`/chronicle/event/${job.event_slug}`} className="text-xs text-primary hover:underline">Open this event</Link>
          )}
        </div>
      )}
    </div>
  );
}

interface Props {
  target: { event: string } | { item: string };
  /** Keep showing the last finished run (inbox rows); otherwise the panel hides when all is done. */
  showFinished?: boolean;
  /** Called when the work ends, so the page can reload its content. */
  onIdle?: () => void;
}

/** Live "behind the scenes" status of an event's or item's background work. */
export default function ActivityPanel({ target, showFinished = false, onIdle }: Props) {
  const key = "event" in target ? `event:${target.event}` : `item:${target.item}`;
  const { data } = useQuery<Activity>({
    queryKey: ["chronicle-activity", key],
    queryFn: () => ("event" in target ? chronicleApi.eventActivity(target.event) : chronicleApi.itemActivity(target.item)),
    refetchInterval: (q) => (q.state.data?.active ? 3000 : false),
  });

  const wasActive = useRef(false);
  const idle = useRef(onIdle);
  idle.current = onIdle;
  useEffect(() => {
    if (!data) return;
    if (wasActive.current && !data.active) idle.current?.();
    wasActive.current = data.active;
  }, [data]);

  const jobs = (data?.jobs ?? []).filter((j) => showFinished || j.status !== "done" || data?.active);
  if (!jobs.length) return null;
  return (
    <section className="rounded-xl border border-border bg-muted/40" aria-label="What is happening behind the scenes">
      <p className="border-b border-border px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Behind the scenes
      </p>
      <div className="divide-y divide-border">{jobs.map((j) => <JobCard key={j.id} job={j} />)}</div>
    </section>
  );
}
