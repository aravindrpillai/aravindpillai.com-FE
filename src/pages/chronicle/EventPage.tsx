import { useEffect } from "react";
import { useLocation, useParams } from "react-router-dom";
import { Helmet } from "react-helmet";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CalendarDays, EyeOff, MapPin, RefreshCw, Send } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { chronicleApi, type EventStatus } from "@/lib/chronicleApi";
import { isChronicleOwner } from "@/lib/chronicleApi";
import ActivityPanel from "./components/ActivityPanel";
import TagGroups, { hasTags } from "./components/TagGroups";
import DossierView from "./components/DossierView";
import Shell from "./components/Shell";

const SECTIONS = [
  ["overview", "Overview"], ["timeline", "Timeline"], ["people", "People"], ["affected", "Affected"],
  ["legal", "Cases"], ["perspectives", "Perspectives"], ["factchecks", "Fact-checks"], ["archive", "Archive"],
  ["sources", "Sources"], ["tags", "Tags"],
] as const;

export default function EventPage() {
  const { slug = "" } = useParams();
  const location = useLocation();
  const qc = useQueryClient();
  const owner = isChronicleOwner();
  const { data: event, isLoading, error } = useQuery({
    queryKey: ["chronicle-event", slug],
    queryFn: () => chronicleApi.event(slug),
    // while a dossier is being (re)built, poll so the page fills in by itself
    refetchInterval: (q) => (q.state.data && (!q.state.data.dossier?.summary || q.state.data.stale) ? 15_000 : false),
  });

  useEffect(() => {
    if (event && location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView({ behavior: "smooth" });
  }, [event, location.hash]);

  const setStatus = useMutation({
    mutationFn: (status: EventStatus) => chronicleApi.updateEvent(slug, { status }),
    onSuccess: (_d, status) => {
      toast.success(status === "published" ? "Published" : status === "hidden" ? "Hidden from search" : "Moved to drafts");
      qc.invalidateQueries({ queryKey: ["chronicle-event", slug] });
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const rebuild = useMutation({
    mutationFn: () => chronicleApi.rebuildEvent(slug),
    onSuccess: () => {
      toast.success("Rebuild started");
      qc.invalidateQueries({ queryKey: ["chronicle-activity", `event:${slug}`] });
      qc.invalidateQueries({ queryKey: ["chronicle-event", slug] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <Shell>
      <Helmet><title>{event ? `${event.title} — Chronicle` : "Chronicle"}</title></Helmet>
      {isLoading && <div className="space-y-4"><Skeleton className="h-12 w-2/3" /><Skeleton className="h-64 w-full" /></div>}
      {error && <p className="py-20 text-center text-muted-foreground">{(error as Error).message}</p>}
      {event && (
        <div className="grid gap-10 lg:grid-cols-[200px_1fr]">
          <nav className="hidden lg:block">
            <div className="sticky top-24 space-y-1 text-sm">
              {SECTIONS.map(([id, label]) => (
                <a key={id} href={`#${id}`} className="block rounded-md px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">{label}</a>
              ))}
            </div>
          </nav>
          <article className="min-w-0 max-w-4xl">
            <header className="mb-8">
              <p className="mb-2 text-xs font-semibold uppercase tracking-widest text-primary">{event.category || "Event"}</p>
              <h1 className="font-display text-3xl font-bold leading-tight md:text-4xl">{event.title}</h1>
              {event.one_line && <p className="mt-2 text-lg text-muted-foreground">{event.one_line}</p>}
              <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted-foreground">
                {event.date_text && <span className="flex items-center gap-1.5"><CalendarDays className="h-4 w-4" />{event.date_text}</span>}
                {event.location && <span className="flex items-center gap-1.5"><MapPin className="h-4 w-4" />{event.location}</span>}
                {!!event.aliases.length && <span>Also known as: {event.aliases.slice(0, 5).join(" · ")}</span>}
              </div>
              {event.stale && event.dossier?.summary && (
                <p className="mt-3 text-xs text-muted-foreground">New material arrived. The dossier below is from before it.</p>
              )}
              <div className="mt-5">
                <ActivityPanel key={slug} target={{ event: slug }}
                               onIdle={() => qc.invalidateQueries({ queryKey: ["chronicle-event", slug] })} />
              </div>
              {owner && (
                <div className="mt-5 rounded-xl border border-border bg-muted/40 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="mr-2 text-sm">Status: <b>{event.status}</b></span>
                    {event.status !== "published" && (
                      <Button size="sm" onClick={() => setStatus.mutate("published")} disabled={setStatus.isPending} className="gap-1.5">
                        <Send className="h-3.5 w-3.5" /> Publish
                      </Button>
                    )}
                    {event.status !== "hidden" && (
                      <Button size="sm" variant="outline" onClick={() => setStatus.mutate("hidden")} disabled={setStatus.isPending} className="gap-1.5">
                        <EyeOff className="h-3.5 w-3.5" /> Hide
                      </Button>
                    )}
                    <Button size="sm" variant="outline" onClick={() => rebuild.mutate()} disabled={rebuild.isPending} className="gap-1.5">
                      <RefreshCw className="h-3.5 w-3.5" /> Rebuild dossier
                    </Button>
                  </div>
                  {!!event.review_notes?.length && (
                    <div className="mt-3 space-y-2">
                      <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-600"><AlertTriangle className="h-3.5 w-3.5" /> Neutrality review findings</p>
                      {event.review_notes.map((n, i) => (
                        <div key={i} className="rounded-lg bg-background p-2 text-xs">
                          <b>{n.problem.replace(/_/g, " ")}</b> in {n.field}: “{n.excerpt}” → {n.suggestion}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </header>
            <DossierView event={event} />
            {hasTags(event.tags) && (
              <section id="tags" className="mt-10 scroll-mt-24">
                <h2 className="mb-3 font-display text-xl font-semibold">Tags</h2>
                <TagGroups tags={event.tags} />
              </section>
            )}
          </article>
        </div>
      )}
    </Shell>
  );
}
