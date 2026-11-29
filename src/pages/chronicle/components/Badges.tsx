import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Verdict } from "@/lib/chronicleApi";
import { LEGAL_STATUS, TIER, VERDICT } from "../format";

export function VerdictBadge({ verdict, confidence }: { verdict: Verdict; confidence?: number }) {
  const v = VERDICT[verdict] ?? VERDICT.pending;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${v.className}`}>
          {v.label}
          {confidence !== undefined && verdict !== "pending" && (
            <span className="font-normal opacity-70">{Math.round(confidence * 100)}%</span>
          )}
        </span>
      </TooltipTrigger>
      <TooltipContent>{v.hint}{confidence !== undefined && verdict !== "pending" ? ` · confidence ${Math.round(confidence * 100)}%` : ""}</TooltipContent>
    </Tooltip>
  );
}

export function LegalBadge({ status }: { status: string }) {
  const s = LEGAL_STATUS[status];
  if (!s || !s.label) return null;
  return <span className={`inline-flex rounded-md px-2 py-0.5 text-[11px] font-semibold ${s.className}`}>{s.label}</span>;
}

export function TierBadge({ tier }: { tier: string }) {
  const t = TIER[tier] ?? TIER.news;
  return <span className={`inline-flex shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${t.className}`}>{t.label}</span>;
}
