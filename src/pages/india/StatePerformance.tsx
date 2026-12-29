/**
 * India Index Comparison (/india/state/performance): how the chosen states rank in 100+ indexes, by category.
 * 5 minutes are free (per IP, once a day, started by itself); then the shared Google sign-in, with 20 minutes a day for
 * this page alone (per person: admin panel -> Access).
 * Rankings the backend does not have yet are looked up by AI in the background; the page asks again until they arrive.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Helmet } from "react-helmet";
import { useSearchParams } from "react-router-dom";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronDown, Clock, ExternalLink, Info, LineChart, Loader2, MapPinned, Plus, RotateCw, Search, Trophy, X } from "lucide-react";
import AccessLayout from "@/components/AccessLayout";
import AccessSignIn from "@/components/AccessSignIn";
import SiteFrame from "@/components/SiteFrame";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { band, indiaApi, type IndiaCatalog, type IndiaIndex, type Performance, type Score, type StateResult } from "@/lib/indiaApi";
import { hasApp, refreshAccess, usageFor, type AccessSession } from "@/lib/accessApi";
import { accessApi, PlaygroundHttpError } from "@/lib/playgroundApi";
import IndexHistory from "./IndexHistory";

const BANDS = [
  { label: "Top 20%", cell: "bg-emerald-200 text-emerald-950" },
  { label: "Above average", cell: "bg-lime-100 text-lime-950" },
  { label: "Middle", cell: "bg-amber-100 text-amber-950" },
  { label: "Below average", cell: "bg-orange-200 text-orange-950" },
  { label: "Bottom 20%", cell: "bg-red-200 text-red-950" },
];
const POLL_MS = 5000;

type Pass =
  | { phase: "starting" }
  | { phase: "free"; token: string; expiresAt: number }
  | { phase: "account"; token: string; left: number | null } // minutes left today, null = no limit
  | { phase: "signin" }
  | { phase: "error"; message: string };

/**
 * What opens the page: the free minutes of this IP, started on arrival and resumed on reload; when they are over, the
 * shared Google session with its minutes for this page; without one, the sign-in screen.
 */
function usePass() {
  const [pass, setPass] = useState<Pass>({ phase: "starting" });

  const openAccount = useCallback((s: AccessSession) => {
    setPass({ phase: "account", token: s.token, left: usageFor("india", s.user).remaining_minutes });
  }, []);

  const start = useCallback(async () => {
    try {
      const s = await accessApi.trial("india");
      return setPass({ phase: "free", token: s.token, expiresAt: Date.parse(s.expires_at ?? "") });
    } catch (err) {
      const e = err as PlaygroundHttpError;
      if (e.status !== 429 && e.status !== 403) return setPass({ phase: "error", message: e.message });
    }
    const session = await refreshAccess();
    if (session && hasApp("india", session) && !usageFor("india", session.user).limit_reached) openAccount(session);
    else setPass({ phase: "signin" });
  }, [openAccount]);
  useEffect(() => { start(); }, [start]);

  useEffect(() => {
    if (pass.phase !== "free") return;
    // At least 5 s, so a wrong clock on this device cannot cause a request loop: the server decides.
    const id = window.setTimeout(start, Math.max(5000, pass.expiresAt - Date.now() + 500));
    return () => window.clearTimeout(id);
  }, [pass, start]);

  // Signed in: each minute the page is visible counts. The server counts it and says when the day's minutes are over.
  const account = pass.phase === "account" ? pass.token : "";
  useEffect(() => {
    if (!account) return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      accessApi.session("india", account).then(
        (s) => setPass((p) => (p.phase === "account" ? { ...p, left: s.usage?.remaining_minutes ?? null } : p)),
        (e: PlaygroundHttpError) => { if (e.status === 401) setPass({ phase: "signin" }); }
      );
    };
    tick();
    const id = window.setInterval(tick, 60000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [account]);

  return { pass, start, openAccount };
}

/** A colour position per state that does not move when other states come and go. */
function useSlots(ids: string[]) {
  const ref = useRef<Record<string, number>>({});
  return useMemo(() => {
    const next = Object.fromEntries(Object.entries(ref.current).filter(([id]) => ids.includes(id)));
    for (const id of ids) {
      if (next[id] === undefined) {
        const used = Object.values(next);
        next[id] = ids.findIndex((_, slot) => !used.includes(slot));
        if (next[id] < 0) next[id] = Math.max(...used) + 1;
      }
    }
    return (ref.current = next);
  }, [ids]);
}

function TimeLeft({ pass }: { pass: Pass }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 5000);
    return () => window.clearInterval(id);
  }, []);
  let text = "";
  if (pass.phase === "free") text = `${Math.max(1, Math.round((pass.expiresAt - now) / 60000))} min free, then sign in`;
  if (pass.phase === "account" && pass.left !== null) text = `${pass.left} min left today`;
  if (!text) return null;
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1 text-xs text-muted-foreground">
      <Clock size={13} /> {text}
    </span>
  );
}

function StatePicker({ catalog, selected, onChange }: { catalog: IndiaCatalog; selected: string[]; onChange: (ids: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const full = selected.length >= catalog.max_states;
  const toggle = (id: string) => {
    if (!selected.includes(id)) {
      if (!full) onChange([...selected, id]);
    } else if (selected.length > 1) onChange(selected.filter((s) => s !== id));
  };
  const groups = [
    { heading: "States", items: catalog.states.filter((s) => !s.union_territory) },
    { heading: "Union territories", items: catalog.states.filter((s) => s.union_territory) },
  ];
  return (
    <div className="flex flex-wrap items-center gap-2">
      {selected.map((id) => {
        const name = catalog.states.find((s) => s.id === id)?.name ?? id;
        return (
          <span key={id} className="inline-flex h-10 items-center gap-1 rounded-full bg-primary/15 pl-4 pr-2 text-sm font-medium">
            {name}
            {selected.length > 1 ? (
              <button type="button" aria-label={`Remove ${name}`} onClick={() => toggle(id)} className="rounded-full p-1.5 hover:bg-primary/20">
                <X size={14} />
              </button>
            ) : <span className="w-2" />}
          </span>
        );
      })}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" className="h-10 rounded-full"><Plus size={16} /> Add state</Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 p-0">
          <Command>
            <CommandInput placeholder="Find a state" />
            {full && <p className="border-b px-3 py-2 text-xs text-muted-foreground">Up to {catalog.max_states} states. Remove one to add another.</p>}
            <CommandList>
              <CommandEmpty>No state found.</CommandEmpty>
              {groups.map((g) => (
                <CommandGroup key={g.heading} heading={g.heading}>
                  {g.items.map((s) => (
                    <CommandItem key={s.id} value={s.name} disabled={full && !selected.includes(s.id)} onSelect={() => toggle(s.id)}>
                      <Check size={14} className={cn("mr-2", !selected.includes(s.id) && "invisible")} /> {s.name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              ))}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Average position (0 best .. 100 worst) and how often the state is near the top or the bottom. */
function Summary({ state }: { state: StateResult }) {
  const bands = Object.values(state.scores).map(band).filter((b): b is number => b !== null);
  const count = (b: number) => bands.filter((x) => x === b).length;
  return (
    <div className="rounded-2xl border bg-card p-4 shadow-soft">
      <h2 className="font-semibold">{state.name}</h2>
      <p className="text-xs text-muted-foreground">
        Ranked in {bands.length} indexes
      </p>
      {bands.length > 0 && <>
      <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-muted" role="img"
        aria-label={BANDS.map((b, i) => `${b.label}: ${count(i)}`).join(", ")}>
        {BANDS.map((b, i) => count(i) > 0 && <span key={b.label} className={b.cell} style={{ flexGrow: count(i) }} title={`${b.label}: ${count(i)}`} />)}
      </div>
      <p className="mt-2 text-sm">
        <b>{count(0)}</b> in the top 20% · <b>{count(4)}</b> in the bottom 20%
      </p>
      </>}
    </div>
  );
}

/** "284000" -> "2,84,000"; anything that is not a plain number stays as it is. */
const readable = (v: string) => (/^-?\d+(\.\d+)?$/.test(v) ? Number(v).toLocaleString("en-IN", { maximumFractionDigits: 2 }) : v);

function ScoreCell({ score, status, best }: { score?: Score; status: string; best: boolean }) {
  const b = band(score);
  if (!score && status !== "ready" && status !== "failed")
    return <div className="flex min-h-16 items-center justify-center rounded-xl bg-muted/60 text-muted-foreground"><Loader2 size={16} className="animate-spin" aria-label="Loading" /></div>;
  if (!score || (b === null && !score.value))
    return <div className="flex min-h-16 items-center justify-center rounded-xl bg-muted/60 px-2 text-center text-xs text-muted-foreground">{status === "ready" ? "No figure in the source" : "Not available now"}</div>;
  const note = [score.source, score.period].filter(Boolean).join(", ");
  return (
    <div className={cn("min-h-16 rounded-xl px-3 py-2", b === null ? "bg-muted text-foreground" : BANDS[b].cell)}>
      <div className="flex flex-wrap items-center gap-x-1.5">
        {b === null ? <span className="text-xs">No rank</span> : (
          <span className="whitespace-nowrap"><b className="text-lg leading-none">{score.rank}</b><span className="text-xs"> / {score.out_of}</span></span>
        )}
        {best && <Trophy size={14} aria-label="Best of the chosen states" />}
        {score.value && <span className="ml-auto text-sm font-medium">{readable(score.value)}</span>}
      </div>
      <div className="mt-0.5 break-words text-[11px] leading-snug">
        {score.url ? (
          <a href={score.url} target="_blank" rel="noopener noreferrer" className="underline decoration-dotted underline-offset-2 hover:decoration-solid">
            {note || "Source"} <ExternalLink size={10} className="inline" />
          </a>
        ) : note}
      </div>
      {b === null && (
        <div className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
          {score.basis === "group" ? "The source only puts states into groups." : "Too few states have a figure to rank them."}
        </div>
      )}
    </div>
  );
}

/** The "i" button: what the index is. */
function About({ index }: { index: IndiaIndex }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`What is ${index.name}?`} className="-my-1.5 rounded-full p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground">
          <Info size={16} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={16} className="max-w-[calc(100vw-2rem)] space-y-2 text-sm">
        <p className="font-semibold">{index.name}</p>
        <p>{index.about}</p>
        <p className="text-xs text-muted-foreground">
          Measured as: {index.measure}. {index.best === "high" ? "Higher" : "Lower"} is better. Usual source: {index.source}.
        </p>
      </PopoverContent>
    </Popover>
  );
}

function CategoryBlock({ id, name, rows, states, status, slots, token, onDenied }: {
  id: string; name: string; rows: IndiaIndex[]; states: StateResult[]; status: Performance["status"]; slots: Record<string, number>; token: string; onDenied: () => void;
}) {
  const [open, setOpen] = useState<string[]>([]);
  const toggle = (key: string) => setOpen((o) => (o.includes(key) ? o.filter((k) => k !== key) : [...o, key]));
  const bestOf = (key: string) => {
    if (states.length < 2) return null;
    const all = states.map((s) => s.scores[key]);
    // Ranks are only comparable inside the same ranking (source, edition and number of states).
    if (all.some((s) => !s?.rank || s.out_of !== all[0].out_of || s.period !== all[0].period)) return null;
    return Math.min(...all.map((s) => s.rank as number));
  };
  const cols = { gridTemplateColumns: `minmax(220px, 1.3fr) repeat(${states.length}, minmax(0, 1fr))` };
  return (
    <section id={`cat-${id}`} aria-label={name} className="scroll-mt-20">
      <div role="table" aria-label={name}>
        <div role="rowgroup" className="sticky top-14 z-10 border-b bg-background/95 backdrop-blur">
          <div role="row" className="py-3 lg:grid lg:gap-2" style={cols}>
            <div role="columnheader"><h2 className="font-display text-xl font-semibold">{name}</h2></div>
            {states.map((s) => (
              <div key={s.id} role="columnheader" className="hidden self-end px-1 text-sm font-semibold lg:block">{s.name}</div>
            ))}
          </div>
        </div>
        <div role="rowgroup" className="divide-y">
          {rows.map((ix) => {
            const best = bestOf(ix.key);
            const expanded = open.includes(ix.key);
            return (
              <div key={ix.key} role="presentation">
              <div role="row" className="grid grid-cols-2 gap-2 py-3 sm:grid-cols-3 lg:[grid-template-columns:var(--cols)]"
                style={{ "--cols": cols.gridTemplateColumns } as React.CSSProperties}>
                <div role="rowheader" className="col-span-full lg:col-span-1 lg:pr-3">
                  <div className="flex items-start justify-between gap-1">
                    <button type="button" aria-expanded={expanded} onClick={() => toggle(ix.key)} title="Show the last 40 years"
                      className="group flex items-start gap-1 text-left font-medium hover:text-primary">
                      <ChevronDown size={16} className={cn("mt-1 shrink-0 text-muted-foreground transition-transform group-hover:text-primary", !expanded && "-rotate-90")} />
                      {ix.name}
                    </button>
                    <About index={ix} />
                  </div>
                  <div className="pl-5 text-xs text-muted-foreground">{ix.measure} · {ix.best === "high" ? "higher" : "lower"} is better</div>
                </div>
                {states.map((s) => (
                  <div key={s.id} role="cell" className={cn("min-w-0", states.length === 1 && "col-span-full lg:col-span-1")}>
                    <div className="mb-1 text-xs font-medium lg:hidden">{s.name}</div>
                    <ScoreCell score={s.scores[ix.key]} status={status[ix.key]} best={best !== null && s.scores[ix.key].rank === best} />
                  </div>
                ))}
              </div>
              {expanded && (
                <div role="row" className="pb-4">
                  <div role="cell" className="rounded-2xl border bg-card p-4">
                    <IndexHistory index={ix} states={states.map((s) => s.id)} slots={slots} token={token} onDenied={onDenied} />
                  </div>
                </div>
              )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-24 text-center">{children}</div>;
}

export default function StatePerformance() {
  const { pass, start, openAccount } = usePass();
  const [params, setParams] = useSearchParams();
  const [category, setCategory] = useState("all");
  const [query, setQuery] = useState("");

  const catalogQ = useQuery({ queryKey: ["india", "catalog"], queryFn: indiaApi.catalog, staleTime: Infinity });
  const catalog = catalogQ.data;

  const wanted = params.get("states");
  const selected = useMemo(() => {
    if (!catalog) return [];
    const known = new Set(catalog.states.map((s) => s.id));
    const ids = [...new Set((wanted ?? "").split(","))].filter((s) => known.has(s)).slice(0, catalog.max_states);
    return ids.length ? ids : [catalog.default_state];
  }, [catalog, wanted]);

  const token = pass.phase === "free" || pass.phase === "account" ? pass.token : "";
  const perfQ = useQuery({
    queryKey: ["india", "performance", selected.join(","), token],
    queryFn: () => indiaApi.performance(token, selected),
    enabled: !!token && selected.length > 0,
    placeholderData: keepPreviousData,
    refetchInterval: (q) => (q.state.data?.loading ? POLL_MS : false),
    retry: (n, e) => !(e instanceof PlaygroundHttpError && e.status >= 400 && e.status < 500) && n < 2,
  });
  const slots = useSlots(useMemo(() => perfQ.data?.states.map((s) => s.id) ?? [], [perfQ.data]));
  const client = useQueryClient();
  const retry = useMutation({
    mutationFn: () => indiaApi.retry<Performance>(token, selected),
    onSuccess: (d) => client.setQueryData(["india", "performance", selected.join(","), token], d),
    onError: (e) => { if (e instanceof PlaygroundHttpError && e.status === 401) start(); },
  });
  const denied = perfQ.error instanceof PlaygroundHttpError && perfQ.error.status === 401;
  useEffect(() => { if (denied) start(); }, [denied, start]);

  const q = query.trim().toLowerCase();
  const groups = useMemo(
    () => (catalog?.categories ?? [])
      .filter((c) => category === "all" || c.id === category)
      .map((c) => ({ ...c, indexes: c.indexes.filter((i) => !q || `${i.name} ${i.measure} ${c.name}`.toLowerCase().includes(q)) }))
      .filter((c) => c.indexes.length),
    [catalog, category, q]
  );
  const total = catalog?.categories.reduce((n, c) => n + c.indexes.length, 0);
  const states = perfQ.data?.states ?? [];
  const statuses = Object.values(perfQ.data?.status ?? {});
  const failed = statuses.includes("failed");

  let body: React.ReactNode;
  if (pass.phase === "signin") {
    body = (
      <AccessLayout
        className="mt-8"
        icon={MapPinned}
        name="India Index Comparison"
        headline="See how every state really ranks"
        description={`Compare Indian states in ${total ?? "more than 100"} indexes, with the published source behind each figure.`}
        features={[
          { icon: Trophy, title: "Ranks by category", text: "Education, jobs, health, governance, freedom and more." },
          { icon: LineChart, title: "Up to 40 years back", text: "Open an index to see how the states changed." },
          { icon: ExternalLink, title: "Sources you can check", text: "Figures link to the report they came from." },
        ]}
        showPolicy={false}
        cardSubtitle={catalog && `The first ${catalog.free_minutes} minutes are free. With a Google account you get ${catalog.account_minutes} more minutes every day.`}
      >
        <AccessSignIn app="india" appLabel="India Index Comparison" onReady={openAccount} />
      </AccessLayout>
    );
  } else if (pass.phase === "error" || catalogQ.error || (perfQ.error && !perfQ.data && !denied)) {
    const message = pass.phase === "error" ? pass.message : (catalogQ.error ?? perfQ.error)?.message;
    body = (
      <Notice>
        <p>{message}</p>
        <Button onClick={() => { start(); catalogQ.refetch(); if (token) perfQ.refetch(); }}>Try again</Button>
      </Notice>
    );
  } else if (!catalog || !perfQ.data) {
    body = <Notice><Loader2 className="animate-spin text-muted-foreground" aria-label="Loading" /></Notice>;
  } else {
    body = (
      <>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{states.map((s) => <Summary key={s.id} state={s} />)}</div>
        {perfQ.data.loading && (
          <p role="status" className="mt-4 flex items-start gap-2 rounded-xl bg-primary/10 px-4 py-3 text-sm">
            <Loader2 size={16} className="mt-0.5 shrink-0 animate-spin" />
            <span>
              Looking up the latest reports for all states: {statuses.filter((s) => s === "ready").length} of {statuses.length} indexes done.
              This takes about half an hour, happens once every 3 months, and continues if you leave this page.
            </span>
          </p>
        )}
        {failed && !perfQ.data.loading && (
          <div role="status" className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-muted px-4 py-3 text-sm">
            Some rankings could not be looked up.
            <Button size="sm" disabled={retry.isPending} onClick={() => retry.mutate()}>
              <RotateCw size={14} className={retry.isPending ? "animate-spin" : ""} /> Try again
            </Button>
            {retry.error && <span className="text-destructive">{retry.error.message}</span>}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search size={16} className="absolute left-3 top-3 text-muted-foreground" />
            <input aria-label="Search indexes" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search indexes"
              className="h-10 w-full rounded-full border bg-card pl-9 pr-4 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring sm:text-sm" />
          </div>
          {[{ id: "all", name: "All" }, ...catalog.categories].map((c) => (
            <button key={c.id} type="button" aria-pressed={category === c.id} onClick={() => setCategory(c.id)}
              className={cn("h-10 rounded-full border px-4 text-sm transition-colors", category === c.id ? "border-foreground bg-foreground text-background" : "bg-card hover:bg-muted")}>
              {c.name}
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
          {BANDS.map((b) => <span key={b.label} className="inline-flex items-center gap-1.5"><span className={cn("h-3 w-3 rounded", b.cell)} />{b.label}</span>)}
          <span>Rank 1 is always the best. Click an index to see its past 40 years.</span>
        </div>

        <div className="mt-6 space-y-10">
          {groups.map((c) => <CategoryBlock key={c.id} id={c.id} name={c.name} rows={c.indexes} states={states} status={perfQ.data.status} slots={slots} token={token} onDenied={start} />)}
          {!groups.length && <p className="py-12 text-center text-muted-foreground">No index matches your search.</p>}
        </div>
        <p className="mt-10 text-xs text-muted-foreground">
          Figures are collected by AI from published reports and can contain mistakes. Ranks are calculated from those figures. Check the linked source before relying on a figure.
          Different indexes cover different years and numbers of states.
        </p>
      </>
    );
  }

  return (
    <SiteFrame className="block px-4 sm:px-6">
      <Helmet>
        <title>India Index Comparison</title>
        {/* index.css hides overflow on body, which would stop the sticky state names; clip does not */}
        <style>{"body { overflow-x: clip; }"}</style>
      </Helmet>
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="font-display text-3xl font-semibold sm:text-4xl">India Index Comparison</h1>
          <TimeLeft pass={pass} />
        </div>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          How Indian states rank in {total ?? "100+"} indexes, from schools and jobs to press freedom.
        </p>
        {catalog && token && (
          <div className="mt-6">
            <StatePicker catalog={catalog} selected={selected} onChange={(ids) => setParams({ states: ids.join(",") }, { replace: true })} />
          </div>
        )}
        {body}
      </div>
    </SiteFrame>
  );
}
