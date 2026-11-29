import type { ItemKind, Verdict } from "@/lib/chronicleApi";

export const VERDICT: Record<Verdict, { label: string; className: string; hint: string }> = {
  supported: { label: "Supported", className: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400 border-emerald-600/30", hint: "Confirmed by independent or primary sources" },
  mostly_supported: { label: "Mostly supported", className: "bg-teal-600/15 text-teal-700 dark:text-teal-400 border-teal-600/30", hint: "Core is right; a detail is wrong or overstated" },
  misleading: { label: "Misleading", className: "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30", hint: "True pieces arranged to mislead, or key context missing" },
  disputed: { label: "Disputed", className: "bg-violet-600/15 text-violet-700 dark:text-violet-400 border-violet-600/30", hint: "Credible sources or courts disagree" },
  false: { label: "False", className: "bg-red-600/15 text-red-700 dark:text-red-400 border-red-600/30", hint: "Contradicted by the evidence" },
  unverifiable: { label: "Unverifiable", className: "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30", hint: "The evidence found does not settle it" },
  opinion: { label: "Opinion", className: "bg-sky-600/15 text-sky-700 dark:text-sky-400 border-sky-600/30", hint: "A value judgement, not a factual claim" },
  pending: { label: "Not checked", className: "bg-muted text-muted-foreground border-border", hint: "Not fact-checked yet" },
};

export const LEGAL_STATUS: Record<string, { label: string; className: string }> = {
  not_applicable: { label: "", className: "" },
  alleged: { label: "Alleged", className: "bg-amber-500/15 text-amber-700 dark:text-amber-400" },
  named_by_inquiry: { label: "Named by inquiry", className: "bg-orange-500/15 text-orange-700 dark:text-orange-400" },
  charged: { label: "Charged", className: "bg-orange-600/15 text-orange-800 dark:text-orange-300" },
  convicted: { label: "Convicted", className: "bg-red-600/15 text-red-700 dark:text-red-400" },
  acquitted: { label: "Acquitted", className: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-400" },
  case_pending: { label: "Case pending", className: "bg-slate-500/15 text-slate-700 dark:text-slate-300" },
  self_admitted: { label: "Admitted", className: "bg-red-500/10 text-red-700 dark:text-red-400" },
  disputed: { label: "Disputed", className: "bg-violet-600/15 text-violet-700 dark:text-violet-400" },
};

export const ROLE: Record<string, string> = {
  leader: "Leader", organiser: "Organiser", participant: "Participant", speaker: "Speaker", official: "Official",
  accused: "Accused", victim: "Victim", affected: "Affected", investigator: "Investigator", judge: "Judge / court",
  witness: "Witness", commentator: "Commentator", location: "Location", other: "Involved",
};

export const TIER: Record<string, { label: string; className: string }> = {
  court: { label: "Court", className: "bg-indigo-600/15 text-indigo-700 dark:text-indigo-300" },
  government: { label: "Government", className: "bg-blue-600/15 text-blue-700 dark:text-blue-300" },
  factcheck: { label: "Fact-checker", className: "bg-emerald-600/15 text-emerald-700 dark:text-emerald-300" },
  wire: { label: "News agency", className: "bg-cyan-600/15 text-cyan-700 dark:text-cyan-300" },
  reference: { label: "Reference", className: "bg-slate-500/15 text-slate-700 dark:text-slate-300" },
  academic: { label: "Academic", className: "bg-purple-600/15 text-purple-700 dark:text-purple-300" },
  news: { label: "News / web", className: "bg-muted text-muted-foreground" },
  archive: { label: "Archive item", className: "bg-primary/15 text-primary" },
};

export const KIND_LABEL: Record<ItemKind, string> = {
  text: "Note", url: "Article", image: "Screenshot", pdf: "PDF", document: "Document", video: "Video", audio: "Audio",
};

export const RELATION: Record<string, string> = {
  led_to: "led to", part_of: "part of", related: "related", follow_up: "follow-up", response_to: "response to",
  about: "about this event", mentions: "mentions it",
};

export const STAGE_DONE = new Set(["ready", "failed", "duplicate"]);

export function formatDate(iso: string | null | undefined, withTime = false): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, withTime
    ? { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }
    : { day: "numeric", month: "short", year: "numeric" });
}

export function formatBytes(bytes = 0): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}
