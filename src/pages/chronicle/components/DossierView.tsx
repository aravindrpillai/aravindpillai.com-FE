import { useMemo } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Gavel, HelpCircle, Info, MessagesSquare, ShieldCheck, Users } from "lucide-react";
import type { DossierSource, EventDetail } from "@/lib/chronicleApi";
import { LegalBadge, TierBadge, VerdictBadge } from "./Badges";
import { Cited, RefList, type CiteTarget } from "./Cited";
import ClaimCard from "./ClaimCard";
import ItemResult from "./ItemResult";
import { RELATION, ROLE, formatDate } from "../format";

function Section({ id, title, icon, children }: { id: string; title: string; icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="mb-3 flex items-center gap-2 font-display text-xl font-semibold">
        {icon}
        {title}
      </h2>
      {children}
    </section>
  );
}

export function useResolver(sources: DossierSource[] | undefined) {
  return useMemo(() => {
    const map = new Map((sources ?? []).map((s) => [s.ref, s]));
    return (key: string): CiteTarget | null => {
      const s = map.get(key.startsWith("S") ? key : `S${key}`);
      if (!s) return null;
      return { href: `#src-${s.ref}`, label: `${s.publisher || (s.kind === "item" ? "Archive item" : "Web")} — ${s.title || s.url}` };
    };
  }, [sources]);
}

/** The whole dossier of an event: summary, timeline, people, legal, perspectives, fact-checks, sources. */
export default function DossierView({ event }: { event: EventDetail }) {
  const d = event.dossier || {};
  const resolve = useResolver(d.sources);
  const people = event.people.length
    ? event.people
    : (d.people ?? []).map((p, i) => ({ ...p, entity_id: -i, wikidata_id: null }));
  const verdicts = Object.entries(d.claim_verdicts ?? {}).filter(([, n]) => n > 0);

  if (!d.summary) {
    return (
      <div className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        There is no dossier for this event yet. It appears here once it has been researched and written.
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <Section id="overview" title="Overview">
        <Cited text={d.summary} resolve={resolve} />
        {d.background && (
          <div className="mt-6">
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted-foreground">Background</h3>
            <Cited text={d.background} resolve={resolve} />
          </div>
        )}
      </Section>

      {!!d.timeline?.length && (
        <Section id="timeline" title="Timeline">
          <ol className="relative ml-3 border-l border-border">
            {d.timeline.map((t, i) => (
              <li key={i} className="mb-5 ml-5">
                <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-primary" />
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">{t.date}</p>
                <p className="text-sm leading-6">
                  {t.event}
                  <RefList refs={t.sources} resolve={resolve} />
                </p>
              </li>
            ))}
          </ol>
        </Section>
      )}

      {!!people.length && (
        <Section id="people" title="People, parties & organisations" icon={<Users className="h-5 w-5 text-muted-foreground" />}>
          <p className="mb-3 text-xs text-muted-foreground">
            Status shows the documented legal or evidentiary standing (alleged, named by an inquiry, charged, convicted,
            acquitted…). An allegation is not a finding.
          </p>
          <div className="grid gap-3 md:grid-cols-2">
            {people.map((p, i) => (
              <div key={`${p.entity_id}-${p.role}-${i}`} className="rounded-xl border border-border bg-card p-4">
                <div className="mb-1 flex flex-wrap items-center gap-2">
                  {p.entity_id > 0 ? (
                    <Link to={`/chronicle/entity/${p.entity_id}`} className="font-semibold hover:text-primary hover:underline">
                      {p.name}
                    </Link>
                  ) : (
                    <span className="font-semibold">{p.name}</span>
                  )}
                  <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium">{ROLE[p.role] ?? p.role}</span>
                  <LegalBadge status={p.status} />
                </div>
                <p className="text-sm leading-6 text-muted-foreground">
                  {p.detail}
                  <RefList refs={p.sources} resolve={resolve} />
                </p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {!!d.affected?.length && (
        <Section id="affected" title="Who was affected">
          <div className="space-y-3">
            {d.affected.map((a, i) => (
              <div key={i} className="rounded-xl border border-border bg-card p-4">
                <p className="font-semibold">{a.group}</p>
                <p className="text-sm leading-6 text-muted-foreground">
                  {a.impact}
                  <RefList refs={a.sources} resolve={resolve} />
                </p>
                {a.figures && <p className="mt-1 text-sm"><span className="font-medium">Figures: </span>{a.figures}</p>}
              </div>
            ))}
          </div>
        </Section>
      )}

      {!!d.legal?.length && (
        <Section id="legal" title="Inquiries, cases & verdicts" icon={<Gavel className="h-5 w-5 text-muted-foreground" />}>
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Body</th>
                  <th className="px-3 py-2">Proceeding</th>
                  <th className="px-3 py-2">Outcome</th>
                </tr>
              </thead>
              <tbody>
                {d.legal.map((l, i) => (
                  <tr key={i} className="border-t border-border align-top">
                    <td className="whitespace-nowrap px-3 py-2 font-medium">{l.date}</td>
                    <td className="px-3 py-2">{l.body}</td>
                    <td className="px-3 py-2">{l.proceeding}</td>
                    <td className="px-3 py-2">
                      {l.outcome}
                      <RefList refs={l.sources} resolve={resolve} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {!!d.perspectives?.length && (
        <Section id="perspectives" title="Perspectives" icon={<MessagesSquare className="h-5 w-5 text-muted-foreground" />}>
          <div className="grid gap-3 md:grid-cols-2">
            {d.perspectives.map((p, i) => (
              <div key={i} className="rounded-xl border border-border bg-card p-4">
                <p className="mb-1 text-sm font-semibold">{p.holder}</p>
                <p className="text-sm leading-6 text-muted-foreground">
                  {p.position}
                  <RefList refs={p.sources} resolve={resolve} />
                </p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {!!d.disputed_points?.length && (
        <Section id="disputed" title="Disputed points">
          <div className="space-y-3">
            {d.disputed_points.map((p, i) => (
              <div key={i} className="rounded-xl border border-violet-500/30 bg-violet-500/5 p-4">
                <p className="font-semibold">{p.point}</p>
                <p className="text-sm leading-6 text-muted-foreground">
                  {p.positions}
                  <RefList refs={p.sources} resolve={resolve} />
                </p>
              </div>
            ))}
          </div>
        </Section>
      )}

      {!!d.consequences?.length && (
        <Section id="consequences" title="Consequences">
          <ul className="list-disc space-y-1 pl-5 text-sm leading-6">
            {d.consequences.map((c, i) => (
              <li key={i}>
                {c.text}
                <RefList refs={c.sources} resolve={resolve} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {!!event.claims.length && (
        <Section id="factchecks" title="Fact-checks" icon={<ShieldCheck className="h-5 w-5 text-muted-foreground" />}>
          {!!verdicts.length && (
            <div className="mb-4 flex flex-wrap gap-2">
              {verdicts.map(([v, n]) => (
                <span key={v} className="flex items-center gap-1.5">
                  <VerdictBadge verdict={v as never} /> <span className="text-xs text-muted-foreground">× {n}</span>
                </span>
              ))}
            </div>
          )}
          <div className="space-y-3">
            {event.claims.map((c) => (
              <ClaimCard key={c.id} claim={c} showItemLink />
            ))}
          </div>
        </Section>
      )}

      {!!event.items.length && (
        <Section id="archive" title={`From the archive (${event.items.length})`}>
          <div className="divide-y divide-border">
            {event.items.map((it) => (
              <ItemResult key={it.id} item={{ ...it, snippet: it.summary }} />
            ))}
          </div>
        </Section>
      )}

      {(!!event.links.length || !!d.related_events?.length) && (
        <Section id="related" title="Related events">
          <div className="flex flex-wrap gap-2">
            {event.links.map((l) => (
              <Link key={`${l.slug}-${l.direction}`} to={`/chronicle/event/${l.slug}`}
                    className="rounded-full border border-border px-3 py-1.5 text-sm hover:border-primary hover:text-primary">
                {l.title} <span className="text-xs text-muted-foreground">· {l.direction === "in" ? "linked from" : RELATION[l.relation] ?? l.relation}</span>
              </Link>
            ))}
            {(d.related_events ?? []).filter((r) => !r.slug || !event.links.some((l) => l.slug === r.slug)).map((r, i) => (
              r.slug ? (
                <Link key={i} to={`/chronicle/event/${r.slug}`} className="rounded-full border border-border px-3 py-1.5 text-sm hover:border-primary">
                  {r.title}
                </Link>
              ) : (
                <Link key={i} to={`/chronicle/search?q=${encodeURIComponent(r.title)}`}
                      className="rounded-full border border-dashed border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground"
                      title={r.note}>
                  {r.title} <span className="text-xs">· {RELATION[r.relation] ?? r.relation}</span>
                </Link>
              )
            ))}
          </div>
        </Section>
      )}

      {(!!d.open_questions?.length || d.confidence_note) && (
        <Section id="uncertain" title="What is uncertain" icon={<HelpCircle className="h-5 w-5 text-muted-foreground" />}>
          {d.confidence_note && <Cited text={d.confidence_note} resolve={resolve} className="mb-3 text-sm" />}
          {!!d.open_questions?.length && (
            <ul className="list-disc space-y-1 pl-5 text-sm leading-6 text-muted-foreground">
              {d.open_questions.map((q, i) => <li key={i}>{q}</li>)}
            </ul>
          )}
        </Section>
      )}

      {!!d.sources?.length && (
        <Section id="sources" title="Sources">
          <ol className="space-y-2 text-sm">
            {d.sources.map((s) => (
              <li key={s.ref} id={`src-${s.ref}`} className="flex scroll-mt-24 gap-3 rounded-lg p-2 target:bg-primary/10">
                <span className="w-8 shrink-0 font-semibold text-primary">{s.ref.replace("S", "")}.</span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <TierBadge tier={s.tier} />
                    <span className="font-medium">{s.publisher || (s.kind === "item" ? "Archive" : "")}</span>
                    {s.date && <span className="text-xs text-muted-foreground">{s.date}</span>}
                  </div>
                  {s.kind === "item" ? (
                    <Link to={`/chronicle/item/${s.id}`} className="text-primary hover:underline">{s.title || "Archive item"}</Link>
                  ) : (
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-primary hover:underline">
                      {s.title || s.url} <ExternalLink className="h-3 w-3 shrink-0" />
                    </a>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </Section>
      )}

      <div className="flex items-start gap-2 rounded-xl bg-muted/50 p-4 text-xs leading-5 text-muted-foreground">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Written by {d.written_by?.model ?? "an AI model"} from the sources above
          {d.audit?.model ? `, reviewed for neutrality by ${d.audit.model}${d.audit.same_provider ? "" : " (a different AI provider)"}` : ""}
          {typeof d.audit?.score === "number" ? ` — neutrality score ${Math.round(d.audit.score * 100)}%` : ""}
          {d.revised_after_audit ? ", revised after that review" : ""}. Version {event.dossier_version}
          {event.dossier_built_at ? `, ${formatDate(event.dossier_built_at, true)}` : ""}.
        </span>
      </div>
    </div>
  );
}
