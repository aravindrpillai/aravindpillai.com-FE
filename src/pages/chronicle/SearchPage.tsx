import { useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Helmet } from "react-helmet";
import { useQuery } from "@tanstack/react-query";
import { ArrowRight, CalendarDays, Loader2, MapPin, Sparkles, Users } from "lucide-react";
import { chronicleApi, type Answer, type EventDetail } from "@/lib/chronicleApi";
import { Skeleton } from "@/components/ui/skeleton";
import { LegalBadge, VerdictBadge } from "./components/Badges";
import { Cited, type CiteTarget } from "./components/Cited";
import { useResolver } from "./components/DossierView";
import ClaimCard from "./components/ClaimCard";
import TagGroups, { hasTags } from "./components/TagGroups";
import ItemResult from "./components/ItemResult";
import Shell from "./components/Shell";
import { ROLE } from "./format";

function AnswerCard({ answer }: { answer: Answer }) {
  const resolve = useMemo(() => {
    const map = new Map(answer.refs.map((r) => [String(r.n), r]));
    return (key: string): CiteTarget | null => {
      const r = map.get(key.replace(/^S/, ""));
      if (!r) return null;
      return { href: r.kind === "event" ? `/chronicle/event/${r.slug}` : `/chronicle/item/${r.id}`, label: r.title };
    };
  }, [answer]);
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
      <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Sparkles className="h-4 w-4 text-primary" /> Answer from the archive
        <span className="ml-auto font-normal normal-case">confidence: {answer.confidence}</span>
      </div>
      <Cited text={answer.answer} resolve={resolve} className="text-[15px]" />
      <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-3">
        {answer.refs.map((r) => (
          <Link key={r.n} to={r.kind === "event" ? `/chronicle/event/${r.slug}` : `/chronicle/item/${r.id}`}
                className="max-w-[16rem] truncate rounded-full bg-muted px-3 py-1 text-xs hover:text-primary">
            {r.n}. {r.title}
          </Link>
        ))}
      </div>
      {!!answer.followups.length && (
        <div className="mt-3 flex flex-wrap gap-2">
          {answer.followups.map((f) => (
            <Link key={f} to={`/chronicle/search?q=${encodeURIComponent(f)}`}
                  className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground hover:border-primary hover:text-primary">
              {f}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Summary + key facts of a strongly matching event, Google "knowledge panel" style. */
function EventPanel({ event }: { event: EventDetail }) {
  const d = event.dossier || {};
  const resolve = useResolver(d.sources);
  const firstParagraph = (d.summary || event.one_line).split(/\n\s*\n/)[0];
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-card">
      <Link to={`/chronicle/event/${event.slug}`} className="font-display text-2xl font-bold hover:text-primary">
        {event.title}
      </Link>
      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
        {event.date_text && <span className="flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{event.date_text}</span>}
        {event.location && <span className="flex items-center gap-1"><MapPin className="h-3.5 w-3.5" />{event.location}</span>}
      </div>
      <Cited text={firstParagraph} resolve={(k) => { const t = resolve(k); return t ? { ...t, href: `/chronicle/event/${event.slug}${t.href}` } : null; }} className="mt-4 text-[15px]" />
      {!!event.people.length && (
        <div className="mt-4">
          <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <Users className="h-3.5 w-3.5" /> Involved
          </p>
          <div className="flex flex-wrap gap-2">
            {event.people.slice(0, 10).map((p) => (
              <Link key={`${p.entity_id}-${p.role}`} to={`/chronicle/entity/${p.entity_id}`}
                    className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1 text-xs hover:border-primary">
                <span className="font-medium">{p.name}</span>
                <span className="text-muted-foreground">{ROLE[p.role] ?? p.role}</span>
                <LegalBadge status={p.status} />
              </Link>
            ))}
          </div>
        </div>
      )}
      {!!Object.keys(d.claim_verdicts ?? {}).length && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fact-checks</span>
          {Object.entries(d.claim_verdicts ?? {}).map(([v, n]) => (
            <span key={v} className="flex items-center gap-1"><VerdictBadge verdict={v as never} /><span className="text-xs text-muted-foreground">{n}</span></span>
          ))}
        </div>
      )}
      <Link to={`/chronicle/event/${event.slug}`} className="mt-5 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
        Full dossier: timeline, people, cases, perspectives & sources <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}

export default function SearchPage() {
  const [params] = useSearchParams();
  const q = (params.get("q") || "").trim();
  const { data, isLoading, error } = useQuery({
    queryKey: ["chronicle-search", q],
    queryFn: () => chronicleApi.search(q),
    enabled: q.length >= 2,
    staleTime: 60_000,
  });

  return (
    <Shell query={q}>
      <Helmet><title>{q ? `${q} — Chronicle` : "Chronicle"}</title></Helmet>
      {isLoading && (
        <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> Searching the archive…</div>
            <Skeleton className="h-40 w-full rounded-2xl" />
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-20 w-full" />)}
          </div>
          <Skeleton className="hidden h-80 rounded-2xl lg:block" />
        </div>
      )}
      {error && <p className="text-sm text-destructive">{(error as Error).message}</p>}
      {data && (
        <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="min-w-0 space-y-6">
            {data.top_event && <div className="lg:hidden"><EventPanel event={data.top_event} /></div>}
            {data.answer && <AnswerCard answer={data.answer} />}
            {data.answer_status === "rate_limited" && (
              <p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">AI answers are limited per hour. The archive results below are still complete.</p>
            )}
            {!data.top_event && !data.items.length && !data.events.length && !hasTags(data.tags) && !data.claims.length && (
              <div className="rounded-2xl border border-dashed border-border p-8 text-center">
                <p className="font-medium">Nothing in the archive matches “{q}” yet.</p>
                <p className="mt-1 text-sm text-muted-foreground">Try another name or spelling. The archivist can research new topics from the Inbox.</p>
              </div>
            )}
            {!!data.items.length && (
              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Archive</p>
                <div className="divide-y divide-border">
                  {data.items.map((it) => <ItemResult key={it.id} item={it} />)}
                </div>
              </div>
            )}
            {!!data.claims.length && (
              <div>
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Fact-checked claims</p>
                <div className="space-y-3">{data.claims.map((c) => <ClaimCard key={c.id} claim={c} />)}</div>
              </div>
            )}
          </div>
          <aside className="space-y-6">
            {data.top_event && <div className="hidden lg:block"><EventPanel event={data.top_event} /></div>}
            {!!data.events.length && (
              <div className="rounded-2xl border border-border bg-card p-5">
                <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {data.top_event ? "Related events" : "Events"}
                </p>
                <div className="space-y-3">
                  {data.events.map((e) => (
                    <Link key={e.slug} to={`/chronicle/event/${e.slug}`} className="block rounded-lg p-2 -m-2 hover:bg-muted">
                      <p className="font-medium leading-snug">{e.title}</p>
                      <p className="text-xs text-muted-foreground">{[e.date_text, e.location].filter(Boolean).join(" · ")}</p>
                      {e.one_line && <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{e.one_line}</p>}
                    </Link>
                  ))}
                </div>
              </div>
            )}
            {(hasTags(data.tags) || !!data.topics.length) && (
              <div className="rounded-2xl border border-border bg-card p-5">
                <TagGroups tags={data.tags} topics={data.topics} />
              </div>
            )}
          </aside>
        </div>
      )}
    </Shell>
  );
}
