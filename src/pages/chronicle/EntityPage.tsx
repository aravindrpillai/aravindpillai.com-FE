import { Link, useParams } from "react-router-dom";
import { Helmet } from "react-helmet";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { chronicleApi } from "@/lib/chronicleApi";
import { LegalBadge } from "./components/Badges";
import TagGroups, { hasTags } from "./components/TagGroups";
import ItemResult from "./components/ItemResult";
import Shell from "./components/Shell";
import { ROLE } from "./format";

export default function EntityPage() {
  const { id = "" } = useParams();
  const { data: ent, isLoading, error } = useQuery({ queryKey: ["chronicle-entity", id], queryFn: () => chronicleApi.entity(id) });
  return (
    <Shell>
      <Helmet><title>{ent ? `${ent.name} — Chronicle` : "Chronicle"}</title></Helmet>
      {isLoading && <Skeleton className="h-48 w-full" />}
      {error && <p className="py-20 text-center text-muted-foreground">{(error as Error).message}</p>}
      {ent && (
        <div className="max-w-4xl">
          <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-primary">{ent.kind}</p>
          <h1 className="font-display text-3xl font-bold">{ent.name}</h1>
          {ent.description && <p className="mt-2 text-muted-foreground">{ent.description}</p>}
          <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
            {!!ent.aliases.length && <span>Also: {ent.aliases.slice(0, 6).join(" · ")}</span>}
            {ent.wikidata_id && (
              <a href={`https://www.wikidata.org/wiki/${ent.wikidata_id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                Wikidata {ent.wikidata_id} <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          <h2 className="mb-3 mt-10 font-display text-xl font-semibold">Involvement in events</h2>
          {ent.events.length ? (
            <div className="space-y-3">
              {ent.events.map((e) => (
                <div key={`${e.slug}-${e.role}`} className="rounded-xl border border-border bg-card p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={`/chronicle/event/${e.slug}`} className="font-semibold hover:text-primary hover:underline">{e.title}</Link>
                    {e.date_text && <span className="text-xs text-muted-foreground">{e.date_text}</span>}
                    <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium">{ROLE[e.role] ?? e.role}</span>
                    <LegalBadge status={e.status} />
                  </div>
                  {e.detail && <p className="mt-1 text-sm leading-6 text-muted-foreground">{e.detail}</p>}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No event dossier lists a role for this entity yet.</p>
          )}

          {!!ent.mentioned_in.length && (
            <>
              <h2 className="mb-3 mt-10 font-display text-xl font-semibold">Also comes up in</h2>
              <div className="space-y-2">
                {ent.mentioned_in.map((e) => (
                  <Link key={e.slug} to={`/chronicle/event/${e.slug}`} className="block rounded-xl border border-border bg-card p-4 hover:border-primary">
                    <p className="font-medium">{e.title}</p>
                    <p className="text-xs text-muted-foreground">{[e.date_text, e.location].filter(Boolean).join(" · ")}</p>
                  </Link>
                ))}
              </div>
            </>
          )}

          {hasTags(ent.tags) && (
            <>
              <h2 className="mb-3 mt-10 font-display text-xl font-semibold">Connected to</h2>
              <TagGroups tags={ent.tags} />
            </>
          )}

          {!!ent.items.length && (
            <>
              <h2 className="mb-1 mt-10 font-display text-xl font-semibold">Archive items mentioning {ent.name}</h2>
              <div className="divide-y divide-border">{ent.items.map((it) => <ItemResult key={it.id} item={it} />)}</div>
            </>
          )}
        </div>
      )}
    </Shell>
  );
}
