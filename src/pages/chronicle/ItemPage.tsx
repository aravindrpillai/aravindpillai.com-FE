import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Helmet } from "react-helmet";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ExternalLink, FileDown } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { chronicleApi, isChronicleOwner, type ItemDetail, type Tags } from "@/lib/chronicleApi";
import ActivityPanel from "./components/ActivityPanel";
import TagGroups, { TAG_GROUPS } from "./components/TagGroups";
import ClaimCard from "./components/ClaimCard";
import { KIND_ICON } from "./components/ItemResult";
import Shell from "./components/Shell";
import { KIND_LABEL, RELATION, STAGE_DONE, domainOf, formatDate } from "./format";

const GROUP_OF: Record<string, keyof Tags> = {
  person: "people", place: "places", party: "organisations", organisation: "organisations", government: "organisations",
  court: "organisations", media: "organisations", community: "communities",
};

function itemTags(item: ItemDetail): Tags {
  const out = Object.fromEntries(TAG_GROUPS.map((g) => [g.id, []])) as unknown as Tags;
  item.entities.forEach((e) =>
    out[GROUP_OF[e.kind] ?? "other"].push({ id: e.id, name: e.name, kind: e.kind, description: e.role, match: false, count: 1 }));
  return out;
}

export default function ItemPage() {
  const qc = useQueryClient();
  const owner = isChronicleOwner();
  const { id = "" } = useParams();
  const [showText, setShowText] = useState(false);
  const { data: item, isLoading, error } = useQuery({ queryKey: ["chronicle-item", id], queryFn: () => chronicleApi.item(id),
    // while it is being processed, fill the page in as results arrive
    refetchInterval: (q) => (q.state.data && !STAGE_DONE.has(q.state.data.status) ? 8000 : false) });
  const Icon = item ? KIND_ICON[item.kind] : null;

  return (
    <Shell>
      <Helmet><title>{item ? `${item.title} — Chronicle` : "Chronicle"}</title></Helmet>
      {isLoading && <Skeleton className="h-64 w-full" />}
      {error && <p className="py-20 text-center text-muted-foreground">{(error as Error).message}</p>}
      {item && (
        <div className="grid gap-10 lg:grid-cols-[1fr_320px]">
          <article className="min-w-0">
            <p className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-primary">
              {Icon && <Icon className="h-4 w-4" />} {KIND_LABEL[item.kind]} {item.publisher && `· ${item.publisher}`}
            </p>
            <h1 className="font-display text-3xl font-bold leading-tight">{item.title}</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {item.content_date_text || (item.content_date && formatDate(item.content_date))}
              {item.source_url && (
                <a href={item.source_url} target="_blank" rel="noopener noreferrer" className="ml-3 inline-flex items-center gap-1 text-primary hover:underline">
                  {domainOf(item.source_url)} <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </p>

            {owner && (
              <div className="mt-6">
                <ActivityPanel key={id} target={{ item: id }}
                               onIdle={() => qc.invalidateQueries({ queryKey: ["chronicle-item", id] })} />
              </div>
            )}

            {item.summary && <div className="mt-6 rounded-2xl border border-border bg-card p-5">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What this item says</p>
              <p className="leading-7">{item.summary}</p>
              {!!item.key_points.length && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
                  {item.key_points.map((k, i) => <li key={i}>{k}</li>)}
                </ul>
              )}
            </div>}

            {(item.framing?.one_sided || !!item.framing?.missing_context?.length || !!item.framing?.loaded_terms?.length) && (
              <div className="mt-4 rounded-2xl border border-amber-500/30 bg-amber-500/5 p-5 text-sm">
                <p className="mb-2 flex items-center gap-1.5 font-semibold text-amber-700 dark:text-amber-400">
                  <AlertTriangle className="h-4 w-4" /> How this item frames things
                </p>
                {item.framing.tone && <p>Tone: <b>{item.framing.tone}</b>{item.framing.one_sided ? " · presents one side" : ""}</p>}
                {!!item.framing.missing_context?.length && (
                  <p className="mt-1">Leaves out: {item.framing.missing_context.join("; ")}</p>
                )}
                {!!item.framing.loaded_terms?.length && (
                  <p className="mt-1">Loaded terms: {item.framing.loaded_terms.map((t) => `“${t}”`).join(", ")}</p>
                )}
              </div>
            )}

            <h2 className="mb-3 mt-10 font-display text-xl font-semibold">Fact-checks of its claims</h2>
            {item.claims.length ? (
              <div className="space-y-3">{item.claims.map((c) => <ClaimCard key={c.id} claim={c} />)}</div>
            ) : (
              <p className="text-sm text-muted-foreground">
                {STAGE_DONE.has(item.status) ? "No check-worthy factual claims were found in this item." : "Not checked yet."}
              </p>
            )}

            {item.text && (
              <div className="mt-10">
                <button onClick={() => setShowText((s) => !s)} className="text-sm font-semibold text-primary">
                  {showText ? "Hide" : "Show"} extracted text
                </button>
                {showText && (
                  <pre className="mt-3 max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-xl bg-muted p-4 text-xs leading-5">
                    {item.text}
                    {item.original_text ? `\n\n────────── original ──────────\n\n${item.original_text}` : ""}
                  </pre>
                )}
              </div>
            )}
          </article>

          <aside className="space-y-6">
            {item.media_url && (
              <div className="overflow-hidden rounded-2xl border border-border bg-card">
                {item.kind === "image" && <img src={item.media_url} alt={item.title} className="w-full" />}
                {item.kind === "video" && <video src={item.media_url} controls className="w-full" />}
                {item.kind === "audio" && <audio src={item.media_url} controls className="w-full p-3" />}
                <a href={item.media_url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 p-3 text-sm text-primary hover:underline">
                  <FileDown className="h-4 w-4" /> Original file {item.original_name && `(${item.original_name})`}
                </a>
              </div>
            )}
            {!!item.events.length && (
              <div className="rounded-2xl border border-border bg-card p-5">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Events</p>
                <div className="space-y-2">
                  {item.events.map((e) => (
                    <Link key={e.slug} to={`/chronicle/event/${e.slug}`} className="block text-sm hover:text-primary">
                      <span className="font-medium">{e.title}</span>
                      <span className="ml-1 text-xs text-muted-foreground">· {RELATION[e.relation] ?? e.relation}</span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {(!!item.entities.length || !!item.topics.length) && (
              <div className="rounded-2xl border border-border bg-card p-5">
                <TagGroups tags={itemTags(item)} topics={item.topics} />
              </div>
            )}
          </aside>
        </div>
      )}
    </Shell>
  );
}
