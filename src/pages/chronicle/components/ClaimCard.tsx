import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ChevronDown, ExternalLink, Scale, Users } from "lucide-react";
import type { Claim } from "@/lib/chronicleApi";
import { TierBadge, VerdictBadge } from "./Badges";
import { formatDate } from "../format";

const STANCE = {
  supports: { label: "supports", className: "text-emerald-600 dark:text-emerald-400" },
  refutes: { label: "contradicts", className: "text-red-600 dark:text-red-400" },
  context: { label: "context", className: "text-muted-foreground" },
};

export default function ClaimCard({ claim, showItemLink = false, actions }: { claim: Claim; showItemLink?: boolean; actions?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const evidence = claim.evidence ?? [];
  const twoJudges = claim.judges.filter((j) => j.provider !== "owner").length > 1;
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex flex-wrap items-start gap-3">
        <VerdictBadge verdict={claim.verdict} confidence={claim.confidence} />
        <p className="min-w-0 flex-1 text-sm font-medium leading-6">{claim.text}</p>
      </div>
      {claim.quote && claim.quote !== claim.text && (
        <p className="mt-2 border-l-2 border-border pl-3 text-xs italic text-muted-foreground">“{claim.quote}”</p>
      )}
      {claim.explanation && <p className="mt-3 whitespace-pre-line text-sm leading-6 text-muted-foreground">{claim.explanation}</p>}
      {claim.correction && (
        <p className="mt-2 text-sm leading-6">
          <span className="font-semibold">What the evidence shows: </span>
          {claim.correction}
        </p>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
        {twoJudges && (
          <span className="flex items-center gap-1" title={claim.judges.map((j) => `${j.provider}/${j.model}: ${j.verdict}`).join(" · ")}>
            <Scale className="h-3 w-3" /> checked by two independent models
          </span>
        )}
        {claim.sensitive && (
          <span className="flex items-center gap-1">
            <Users className="h-3 w-3" /> concerns a named person / group
          </span>
        )}
        {claim.needs_review && !claim.reviewed && (
          <span className="flex items-center gap-1 text-amber-600">
            <AlertTriangle className="h-3 w-3" /> awaiting human review
          </span>
        )}
        {claim.reviewed && <span>reviewed by the archivist</span>}
        {claim.reused && <span>verdict reused from an earlier check</span>}
        {claim.checked_at && <span>checked {formatDate(claim.checked_at)}</span>}
        {showItemLink && claim.item_id && (
          <Link to={`/chronicle/item/${claim.item_id}`} className="text-primary hover:underline">
            from archive item
          </Link>
        )}
        {evidence.length > 0 && (
          <button onClick={() => setOpen((o) => !o)} className="ml-auto flex items-center gap-1 font-medium text-primary">
            {evidence.length} evidence passage{evidence.length > 1 ? "s" : ""}
            <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
          </button>
        )}
      </div>

      {open && (
        <div className="mt-3 space-y-2">
          {evidence.map((e, i) => (
            <div key={i} className="rounded-lg bg-muted/50 p-3 text-xs">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <TierBadge tier={e.source.tier} />
                <a href={e.source.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-center gap-1 font-semibold hover:underline">
                  <span className="truncate">{e.source.publisher || e.source.domain}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
                {e.source.published && <span className="text-muted-foreground">{e.source.published}</span>}
                <span className={`ml-auto font-semibold ${STANCE[e.stance].className}`}>{STANCE[e.stance].label}</span>
              </div>
              {e.source.title && <p className="mb-1 font-medium">{e.source.title}</p>}
              <p className="leading-5 text-muted-foreground">“{e.passage}”</p>
            </div>
          ))}
        </div>
      )}
      {actions && <div className="mt-3 border-t border-border pt-3">{actions}</div>}
    </div>
  );
}
