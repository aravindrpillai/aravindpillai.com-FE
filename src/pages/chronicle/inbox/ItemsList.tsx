import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, ChevronDown, Copy, Eye, EyeOff, Loader2, RotateCcw, Search, Trash2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { chronicleApi, type ItemCard, type ItemStatus } from "@/lib/chronicleApi";
import ActivityPanel from "../components/ActivityPanel";
import { KIND_ICON } from "../components/ItemResult";
import { KIND_LABEL, STAGE_DONE, formatBytes, formatDate } from "../format";

const FILTERS: { id: "" | ItemStatus; label: string }[] = [
  { id: "", label: "All" }, { id: "processing", label: "Processing" }, { id: "queued", label: "Queued" },
  { id: "ready", label: "Ready" }, { id: "failed", label: "Failed" }, { id: "duplicate", label: "Duplicates" },
];

function StatusCell({ it }: { it: ItemCard }) {
  if (it.status === "ready") return <span className="flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 className="h-3.5 w-3.5" /> Ready</span>;
  if (it.status === "duplicate") return <span className="flex items-center gap-1 text-xs text-muted-foreground"><Copy className="h-3.5 w-3.5" /> Duplicate</span>;
  if (it.status === "failed") return <span className="flex items-center gap-1 text-xs text-destructive" title={it.error}><XCircle className="h-3.5 w-3.5" /> Failed</span>;
  return (
    <div className="w-36">
      <div className="mb-1 flex items-center gap-1 text-xs text-muted-foreground">
        <Loader2 className="h-3 w-3 animate-spin" /> {it.stage || it.status}
      </div>
      <Progress value={it.progress ?? 0} className="h-1" />
    </div>
  );
}

export default function ItemsList({ refreshKey, onAuthError }: { refreshKey: number; onAuthError: () => void }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<"" | ItemStatus>("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState("");
  const { data, error } = useQuery({
    queryKey: ["chronicle-inbox", status, q, page, refreshKey],
    queryFn: () => chronicleApi.inbox({ status, q, page }),
    refetchInterval: (query) => (query.state.data?.items.some((i) => !STAGE_DONE.has(i.status)) ? 4000 : 30_000),
  });
  useEffect(() => {
    if (error && (error as { status?: number }).status === 401) onAuthError();
  }, [error, onAuthError]);

  const refresh = () => qc.invalidateQueries({ queryKey: ["chronicle-inbox"] });
  const retry = useMutation({ mutationFn: (id: string) => chronicleApi.retryItem(id), onSuccess: () => { toast.success("Queued again"); refresh(); } });
  const del = useMutation({ mutationFn: (id: string) => chronicleApi.deleteItem(id), onSuccess: () => { toast.success("Deleted"); refresh(); } });
  const toggle = useMutation({
    mutationFn: (it: ItemCard) => chronicleApi.updateItem(it.id, { is_public: !it.is_public }),
    onSuccess: refresh,
  });

  return (
    <div className="rounded-2xl border border-border bg-card">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-3">
        {FILTERS.map((f) => (
          <button key={f.id} onClick={() => { setStatus(f.id); setPage(1); }}
                  className={`rounded-full px-3 py-1 text-xs font-medium ${status === f.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}>
            {f.label}{f.id && data?.counts[f.id] ? ` (${data.counts[f.id]})` : ""}
          </button>
        ))}
        <div className="relative ml-auto w-56">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} placeholder="Filter…" className="h-9 pl-8" />
        </div>
      </div>
      <div className="divide-y divide-border">
        {data?.items.map((it) => {
          const Icon = KIND_ICON[it.kind];
          return (
            <div key={it.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <Icon className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <Link to={`/chronicle/item/${it.id}`} className="block truncate font-medium hover:text-primary">
                  {it.title || it.original_name || it.source_url || "(processing…)"}
                </Link>
                <p className="truncate text-xs text-muted-foreground">
                  {KIND_LABEL[it.kind]} · {formatDate(it.created_at, true)}
                  {it.size ? ` · ${formatBytes(it.size)}` : ""}
                  {it.cost_usd ? ` · $${it.cost_usd.toFixed(4)}` : ""}
                  {it.error ? ` · ${it.error}` : ""}
                </p>
              </div>
              <StatusCell it={it} />
              <div className="flex items-center gap-1">
                <Button size="icon" variant="ghost" title="Behind the scenes" aria-expanded={openId === it.id}
                        onClick={() => setOpenId((o) => (o === it.id ? "" : it.id))}>
                  <ChevronDown className={`h-4 w-4 transition-transform ${openId === it.id ? "rotate-180" : ""}`} />
                </Button>
                <Button size="icon" variant="ghost" title={it.is_public ? "Public — click to make private" : "Private — click to publish"} onClick={() => toggle.mutate(it)}>
                  {it.is_public ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                </Button>
                {(it.status === "failed" || it.status === "ready") && (
                  <Button size="icon" variant="ghost" title="Process again" onClick={() => retry.mutate(it.id)}>
                    <RotateCcw className="h-4 w-4" />
                  </Button>
                )}
                <Button size="icon" variant="ghost" title="Delete (also from S3)"
                        onClick={() => window.confirm("Delete this item and its files?") && del.mutate(it.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
              {openId === it.id && <div className="w-full"><ActivityPanel target={{ item: it.id }} showFinished onIdle={refresh} /></div>}
            </div>
          );
        })}
        {data && !data.items.length && <p className="p-8 text-center text-sm text-muted-foreground">Nothing here yet.</p>}
      </div>
      {data && data.pages > 1 && (
        <div className="flex items-center justify-center gap-3 border-t border-border p-3 text-sm">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Previous</Button>
          <span>{page} / {data.pages}</span>
          <Button size="sm" variant="outline" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>Next</Button>
        </div>
      )}
    </div>
  );
}
