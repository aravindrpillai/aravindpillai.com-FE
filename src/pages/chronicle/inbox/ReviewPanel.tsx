import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { chronicleApi, type Claim, type Verdict } from "@/lib/chronicleApi";
import ClaimCard from "../components/ClaimCard";
import { VERDICT } from "../format";

function ClaimReview({ claim, onDone }: { claim: Claim; onDone: () => void }) {
  const [verdict, setVerdict] = useState<Verdict>(claim.verdict);
  const save = useMutation({
    mutationFn: () => chronicleApi.reviewClaim(claim.id, { verdict, reviewed: true }),
    onSuccess: () => { toast.success("Saved"); onDone(); },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <ClaimCard
      claim={claim}
      showItemLink
      actions={
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Your verdict:</span>
          <select value={verdict} onChange={(e) => setVerdict(e.target.value as Verdict)}
                  className="rounded-md border border-border bg-background px-2 py-1 text-sm">
            {(Object.keys(VERDICT) as Verdict[]).filter((v) => v !== "pending").map((v) => (
              <option key={v} value={v}>{VERDICT[v].label}</option>
            ))}
          </select>
          <Button size="sm" className="gap-1.5" onClick={() => save.mutate()} disabled={save.isPending}>
            <Check className="h-3.5 w-3.5" /> {verdict === claim.verdict ? "Confirm" : "Override"}
          </Button>
        </div>
      }
    />
  );
}

/** Dossiers held back by the neutrality audit + claims where independent judges disagreed. */
export default function ReviewPanel() {
  const qc = useQueryClient();
  const { data } = useQuery({ queryKey: ["chronicle-review"], queryFn: chronicleApi.review, refetchInterval: 30_000 });
  const refresh = () => qc.invalidateQueries({ queryKey: ["chronicle-review"] });
  const publish = useMutation({
    mutationFn: (slug: string) => chronicleApi.updateEvent(slug, { status: "published" }),
    onSuccess: () => { toast.success("Published"); refresh(); },
  });
  if (!data) return null;
  return (
    <div className="space-y-8">
      <div>
        <h3 className="mb-3 font-semibold">Event dossiers ({data.events.length})</h3>
        {!data.events.length && <p className="text-sm text-muted-foreground">Nothing waiting.</p>}
        <div className="space-y-3">
          {data.events.map((e) => (
            <div key={e.slug} className="rounded-xl border border-border bg-card p-4">
              <div className="flex flex-wrap items-center gap-2">
                <Link to={`/chronicle/event/${e.slug}`} className="font-semibold hover:text-primary hover:underline">{e.title}</Link>
                <span className="rounded bg-muted px-2 py-0.5 text-xs">{e.status}</span>
                {!e.has_dossier && <span className="text-xs text-muted-foreground">dossier not built yet</span>}
                {e.has_dossier && (
                  <Button size="sm" className="ml-auto gap-1.5" onClick={() => publish.mutate(e.slug)}>
                    <Send className="h-3.5 w-3.5" /> Publish
                  </Button>
                )}
              </div>
              {e.review_notes.map((n, i) => (
                <p key={i} className="mt-2 flex gap-1.5 text-xs text-muted-foreground">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0 text-amber-600" />
                  <span><b>{n.problem.replace(/_/g, " ")}</b> ({n.field}): “{n.excerpt}” → {n.suggestion}</span>
                </p>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div>
        <h3 className="mb-3 font-semibold">Claims to review ({data.claims.length})</h3>
        <p className="mb-3 text-xs text-muted-foreground">
          Sensitive claims judged false / misleading / disputed, and claims where two independent models disagreed.
        </p>
        <div className="space-y-3">
          {data.claims.map((c) => <ClaimReview key={c.id} claim={c} onDone={refresh} />)}
        </div>
      </div>
    </div>
  );
}
