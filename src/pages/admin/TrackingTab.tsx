/**
 * Tracking: everyone who opened the site, grouped by the visitor cookie, with the pages they opened and their
 * sign-in attempts. Requests without a cookie (scripts calling the API directly) are grouped by IP.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle, ArrowLeft, Bell, BellOff, Check, Clock, FileText, Fingerprint, KeyRound, Loader2, MapPin, Merge, Monitor,
  ChevronDown, Globe, Network, Pencil, RefreshCw, Search, Smartphone, Trash2, Users, Wifi, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  fmtDate, panelApi, relative, type IPIntel, type RelatedVisitor, type Visitor, type VisitorDetail, type VisitorEvent,
} from "@/lib/panelApi";
import { usePanel } from "./context";

const AREAS: Record<string, string> = { chat: "Chat", chat_admin: "Chat admin", admin: "Admin panel" };
const OUTCOMES: Record<string, string> = {
  ok: "signed in", wrong_code: "wrong code", wrong_password: "wrong password", unknown_chat: "no such chat",
  unknown_user: "right code, user not registered", locked: "chat is locked", missing_code: "no code sent",
  blocked: "refused, too many attempts", failed: "failed",
};

const nameOf = (v: Visitor) => v.alias || (v.kind === "ip" ? `No cookie · ${v.ip}` : `User ${v.id}`);
const systemOf = (v: Visitor) =>
  [v.device.os === "iPhone" ? "iOS" : v.device.os === "iPad" ? "iPadOS" : v.device.os, v.device.os_version].filter(Boolean).join(" ");
/** Make and model; empty for computers, whose browsers never tell. */
const modelOf = (v: Visitor) => (v.device.os === "macOS" ? "" : [v.device.make, v.device.model].filter(Boolean).join(" "));
const deviceOf = (v: Visitor) =>
  v.device.type === "Bot"
    ? `Bot (${v.device.browser})`
    : v.device.type === "Script"
    ? `Script (${v.device.browser})`
    : [modelOf(v), `${v.device.browser} on ${systemOf(v)}`, v.device.type].filter(Boolean).join(" · ");

function placeOf(i?: IPIntel | null) {
  const d = i?.data;
  return d?.country ? [d.city, d.region, d.country].filter(Boolean).join(", ")
    : i?.error.startsWith("Private") ? "Local network" : i?.error || "Unknown location";
}

function connectionOf(i?: IPIntel | null) {
  const d = i?.data;
  if (!d?.country) return "";
  return d.proxy ? "Proxy / VPN / Tor" : d.hosting ? "Hosting / data centre" : d.mobile ? "Mobile network" : "Home or business";
}

/** Clock in a time zone, or "" when the zone is unknown to this browser. */
function timeIn(zone?: string) {
  try {
    return zone ? new Date().toLocaleString(undefined, { timeZone: zone, dateStyle: "medium", timeStyle: "short" }) : "";
  } catch {
    return "";
  }
}

function Facts({ rows }: { rows: [string, React.ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[120px_1fr] gap-x-4 gap-y-1.5 text-sm">
      {rows.filter(([, x]) => x).map(([k, x]) => (
        <div key={k} className="contents">
          <dt className="text-muted-foreground first-letter:uppercase">{k}</dt>
          <dd className="break-words">{x}</dd>
        </div>
      ))}
    </dl>
  );
}

function Tag({ className, children }: { className: string; children: React.ReactNode }) {
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

function Tags({ v }: { v: Visitor }) {
  const d = v.intel?.data;
  return (
    <>
      {v.failed_attempts > 0 && (
        <Tag className="bg-red-100 text-red-700">
          <AlertTriangle size={12} /> {v.failed_attempts} failed sign-in{v.failed_attempts === 1 ? "" : "s"}
        </Tag>
      )}
      {v.ignored && <Tag className="bg-muted text-muted-foreground"><BellOff size={12} /> Ignored</Tag>}
      {v.device.type === "Bot" && <Tag className="bg-violet-100 text-violet-700">Bot</Tag>}
      {d?.proxy && <Tag className="bg-red-100 text-red-700">Proxy / VPN / Tor</Tag>}
      {d?.hosting && <Tag className="bg-amber-100 text-amber-800">Hosting / data centre</Tag>}
      {d?.mobile && <Tag className="bg-sky-100 text-sky-700">Mobile network</Tag>}
    </>
  );
}

function Section({ title, icon: Icon, children }: { title: string; icon: typeof Clock; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border-2 border-border bg-card">
      <h3 className="flex items-center gap-2 border-b border-border px-5 py-3 font-semibold">
        <Icon size={16} className="text-muted-foreground" /> {title}
      </h3>
      <div className="p-5">{children}</div>
    </section>
  );
}

const Spinner = () => (
  <div className="flex justify-center py-20">
    <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
  </div>
);

function EventRow({ e }: { e: VisitorEvent }) {
  const failed = e.kind === "attempt" && e.outcome !== "ok";
  const Icon = e.kind === "page" ? FileText : failed ? AlertTriangle : KeyRound;
  return (
    <li className="flex items-start gap-3 py-2 text-sm">
      <Icon size={15} className={`mt-0.5 shrink-0 ${failed ? "text-red-600" : "text-muted-foreground"}`} />
      <div className="min-w-0 flex-1 break-words">
        {e.kind === "page" ? (
          <span className="font-mono">{e.path}</span>
        ) : (
          <span className={failed ? "text-red-700" : ""}>
            {AREAS[e.area] || e.area}: {OUTCOMES[e.outcome] || e.outcome}
            {e.count > 1 && ` × ${e.count}`}
            {e.detail && <span className="font-mono text-muted-foreground"> · {e.detail}</span>}
          </span>
        )}
        {e.referrer && <span className="text-xs text-muted-foreground"> from {e.referrer}</span>}
      </div>
      <div className="shrink-0 text-right text-xs text-muted-foreground">
        <div>{fmtDate(e.last_at)}</div>
        <div className="font-mono">{e.ip}</div>
      </div>
    </li>
  );
}

/** One line of the summary at the top of a user's page. */
function Fact({ icon: Icon, label, value, note }: { icon: typeof Clock; label: string; value: React.ReactNode; note?: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <Icon size={18} className="mt-0.5 shrink-0 text-primary" />
      <div className="min-w-0">
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="break-words font-medium">{value || "Unknown"}</div>
        {note && <div className="break-words text-sm text-muted-foreground">{note}</div>}
      </div>
    </div>
  );
}

/** The user's name with a pencil, or the alias field while there is no alias yet. */
function AliasEditor({ v, busy, onSave }: { v: Visitor; busy: boolean; onSave: (alias: string) => Promise<boolean> }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(v.alias);
  const open = editing || !v.alias;

  return (
    <div className="min-w-0 flex-1">
      {(!open || !v.alias) && (
        <div className="flex items-center gap-1">
          <h2 className="break-words text-xl font-semibold">{nameOf(v)}</h2>
          {!open && (
            <Button
              variant="ghost" size="icon" className="h-8 w-8 shrink-0 rounded-lg" aria-label="Edit alias" title="Edit alias"
              onClick={() => { setValue(v.alias); setEditing(true); }}
            >
              <Pencil size={15} />
            </Button>
          )}
        </div>
      )}
      {open && (
        <form
          className={`flex max-w-md gap-2 ${v.alias ? "" : "mt-2"}`}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onSave(value)) setEditing(false);
          }}
        >
          <Input
            aria-label="Alias" autoFocus={editing} value={value} maxLength={80} placeholder="Give this user an alias"
            onChange={(e) => setValue(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setEditing(false)}
            className="h-10 rounded-xl border-2"
          />
          <Button type="submit" className="h-10 gap-2 rounded-xl" disabled={busy || value.trim() === v.alias}>
            <Check size={16} /> Save
          </Button>
          {editing && (
            <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0 rounded-xl" aria-label="Cancel" title="Cancel" onClick={() => setEditing(false)}>
              <X size={16} />
            </Button>
          )}
        </form>
      )}
    </div>
  );
}

/** One IP with everything the lookup knows; click to fold. */
function IPEntry({ i, latest, browserZone }: { i: VisitorDetail["ips"][number]; latest: boolean; browserZone?: string }) {
  const net = i.intel?.data || {};
  const zonesDiffer = !!timeIn(net.timezone) && !!timeIn(browserZone) && timeIn(net.timezone) !== timeIn(browserZone);
  const hasPoint = typeof net.lat === "number" && typeof net.lon === "number";
  const rows: [string, React.ReactNode][] = [
    ["City", [net.city, net.district].filter(Boolean).join(", ")],
    ["Region", net.region],
    ["Postcode", net.zip],
    ["Country", [net.country, net.continent].filter(Boolean).join(", ")],
    ["Coordinates", hasPoint && (
      <a className="text-primary underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${net.lat},${net.lon}`}>
        {net.lat}, {net.lon} (map)
      </a>
    )],
    ["Local time", timeIn(net.timezone) && `${timeIn(net.timezone)} (${net.timezone})`],
    ["Provider", net.isp],
    ["Organisation", net.org],
    ["Network", [net.as, net.as_name].filter(Boolean).join(" · ")],
    ["Reverse DNS", net.reverse_dns],
    ["Connection", connectionOf(i.intel)],
    ["Currency", net.currency],
    ["First used", fmtDate(i.first_at)],
    ["Last used", fmtDate(i.last_at)],
    ["Requests", i.count],
  ];
  return (
    <details open={latest} className="group">
      <summary className="flex cursor-pointer list-none items-center gap-2 py-3 [&::-webkit-details-marker]:hidden">
        <div className="min-w-0 flex-1">
          <div className="break-all font-mono text-sm font-semibold">{i.ip}</div>
          <div className="text-sm text-muted-foreground">{[placeOf(i.intel), net.isp].filter(Boolean).join(" · ")}</div>
        </div>
        {latest && <Tag className="bg-emerald-100 text-emerald-700">Latest</Tag>}
        <ChevronDown size={16} className="shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
      </summary>
      <div className="pb-4">
        {latest && zonesDiffer && (
          <p className="mb-3 rounded-xl bg-amber-100 px-3 py-2 text-sm text-amber-800">
            The device's clock is set to {browserZone}, but this IP is in {net.timezone}. They may be using a VPN or travelling.
          </p>
        )}
        <Facts rows={rows} />
      </div>
    </details>
  );
}

// ---------------------------------------------------------------- one visitor
function Detail({ id, onBack, onOpen }: { id: number; onBack: () => void; onOpen: (id: number) => void }) {
  const { token, fail } = usePanel();
  const [v, setV] = useState<VisitorDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [merging, setMerging] = useState<RelatedVisitor | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    try {
      setV(await panelApi.visitor(token, id));
    } catch (e) {
      fail(e, "Failed to load the user");
      onBack();
    }
  }, [token, id, fail, onBack]);

  useEffect(() => {
    load();
  }, [load]);

  const act = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      await load();
      return true;
    } catch (e) {
      fail(e, "Could not save");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await panelApi.deleteVisitor(token, id);
      toast.success("User deleted");
      onBack();
    } catch (e) {
      fail(e, "Delete failed");
      setBusy(false);
    }
  };

  if (!v) return <Spinner />;
  const shownAbove = ["model", "platform_version", "browser_version"];
  const facts: [string, React.ReactNode][] = [
    ["Type", v.device.type],
    ["Make", v.device.make],
    ["Model", v.device.model && (v.device.model_is_guess ? `${v.device.model} (one of these, judging by screen size)` : v.device.model)],
    ["System", systemOf(v)],
    ["Browser", `${v.device.browser} ${v.device.browser_version}`],
    ...Object.entries(v.client_info).filter(([k]) => !shownAbove.includes(k)).map(([k, x]): [string, string] => [k.replace(/_/g, " "), x]),
    ["Fingerprint", v.fingerprint],
    ["User agent", v.user_agent],
  ];
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" className="gap-2 rounded-xl" onClick={onBack}>
          <ArrowLeft size={16} /> All users
        </Button>
        <Button
          variant="outline"
          className="ml-auto gap-2 rounded-xl"
          disabled={busy}
          onClick={() => act(() => panelApi.updateVisitor(token, v.id, { ignored: !v.ignored }), v.ignored ? "Tracking again" : "Ignored")}
        >
          {v.ignored ? <><Bell size={16} /> Track again</> : <><BellOff size={16} /> Ignore</>}
        </Button>
        <Button
          variant="outline"
          className="gap-2 rounded-xl text-red-600 hover:bg-red-50 hover:text-red-700"
          disabled={busy}
          onClick={() => setDeleting(true)}
        >
          <Trash2 size={16} /> Delete
        </Button>
      </div>

      <div className="rounded-2xl border-2 border-border bg-card p-5">
        <AliasEditor v={v} busy={busy} onSave={(alias) => act(() => panelApi.updateVisitor(token, v.id, { alias }), "Alias saved")} />
        <div className="mt-2 flex flex-wrap gap-1.5"><Tags v={v} /></div>
        {v.ignored && <p className="mt-3 text-sm text-muted-foreground">Nothing this user does is being logged, including sign-in attempts.</p>}
        <div className="mt-4 grid gap-x-6 gap-y-4 border-t border-border pt-4 sm:grid-cols-2 xl:grid-cols-3">
          <Fact
            icon={v.device.type === "Phone" || v.device.type === "Tablet" ? Smartphone : Monitor}
            label={v.device.model_is_guess ? "Device (one of these)" : "Device"}
            value={modelOf(v) || (v.device.os === "Unknown" ? v.device.type : `${systemOf(v)} ${v.device.type.toLowerCase()}`)}
            note={modelOf(v) ? `${systemOf(v)} · ${v.device.type}` : ""}
          />
          <Fact icon={Globe} label="Browser" value={v.device.browser} note={v.device.browser_version && `Version ${v.device.browser_version}`} />
          <Fact icon={MapPin} label="Location" value={placeOf(v.intel)} note={timeIn(v.intel?.data.timezone) && `Local time ${timeIn(v.intel?.data.timezone)}`} />
          <Fact icon={Wifi} label="Provider" value={v.intel?.data.isp || v.intel?.data.org} note={connectionOf(v.intel)} />
          <Fact icon={Clock} label="Last seen" value={relative(v.last_seen)} note={`First seen ${fmtDate(v.first_seen)}`} />
          <Fact icon={FileText} label="Activity" value={plural(v.page_views, "page")} note={plural(v.visits, "visit")} />
        </div>
      </div>

      {v.related.length > 0 && (
        <Section title="Possibly the same person" icon={Fingerprint}>
          <p className="mb-3 text-sm text-muted-foreground">
            A home, office or mobile network shares an IP, so this is a hint, not proof. Users with the same fingerprint are joined automatically, unless you gave them different aliases.
          </p>
          <ul className="divide-y divide-border">
            {v.related.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <button className="font-medium underline-offset-2 hover:underline" onClick={() => onOpen(r.id)}>{nameOf(r)}</button>
                {r.reasons.includes("fingerprint") && <Tag className="bg-violet-100 text-violet-700">Same fingerprint</Tag>}
                {r.reasons.includes("ip") && <Tag className="bg-sky-100 text-sky-700">Same IP</Tag>}
                <span className="text-muted-foreground">{deviceOf(r)} · {relative(r.last_seen)}</span>
                {v.kind === "browser" && r.kind === "browser" && (
                  <Button variant="outline" size="sm" className="ml-auto gap-1.5 rounded-lg" disabled={busy} onClick={() => setMerging(r)}>
                    <Merge size={14} /> Merge
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Activity" icon={Clock}>
        {v.events.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing in the last 90 days.</p>
        ) : (
          <ul className="max-h-[32rem] divide-y divide-border overflow-y-auto">{v.events.map((e) => <EventRow key={e.id} e={e} />)}</ul>
        )}
        {v.events.length >= 500 && <p className="mt-3 text-xs text-muted-foreground">Showing the latest 500 entries.</p>}
      </Section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <Section title="IP addresses" icon={Network}>
          {v.ips.length === 0 && <p className="text-sm text-muted-foreground">None in the last 90 days.</p>}
          <div className="-my-3 divide-y divide-border">
            {v.ips.map((i, n) => <IPEntry key={i.ip} i={i} latest={n === 0} browserZone={v.client_info.timezone} />)}
          </div>
          {v.ips.some((i) => i.intel?.data.country) && (
            <p className="mt-6 text-xs text-muted-foreground">Places are approximate: usually the right city or region, never a street address.</p>
          )}
        </Section>
        <Section title="Device" icon={Monitor}>
          <Facts rows={facts} />
        </Section>
      </div>

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {nameOf(v)}?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the alias, all activity, IPs and device details, including anything merged into this user. It can't be undone.
              If they come back, they are logged as a new user{v.ignored ? " and are no longer ignored" : ""}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction className="bg-red-600 text-white hover:bg-red-700" onClick={remove}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!merging} onOpenChange={(o) => !o && setMerging(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Merge {merging && nameOf(merging)} into {nameOf(v)}?</AlertDialogTitle>
            <AlertDialogDescription>
              Their history moves here and future visits from both are logged as {nameOf(v)}
              {v.ignored ? ", which is ignored, so neither will be logged" : ""}. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => merging && act(() => panelApi.mergeVisitor(token, v.id, merging.id), "Merged")}>Merge</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ---------------------------------------------------------------- list
const FILTERS = [
  { id: "all", label: "All", test: () => true },
  { id: "failed", label: "Failed sign-ins", test: (v: Visitor) => v.failed_attempts > 0 },
  { id: "unnamed", label: "No alias", test: (v: Visitor) => !v.alias },
  { id: "ignored", label: "Ignored", test: (v: Visitor) => v.ignored },
] as const;

export default function TrackingTab() {
  const { token, fail } = usePanel();
  const [rows, setRows] = useState<Visitor[] | null>(null);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await panelApi.visitors(token);
      setRows(d.visitors);
      setTotal(d.total);
    } catch (e) {
      fail(e, "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [token, fail]);

  useEffect(() => {
    if (open === null) load();
  }, [load, open]);

  const back = useCallback(() => setOpen(null), []);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const test = FILTERS.find((f) => f.id === filter)!.test;
    return (rows || []).filter(
      (v) => test(v) && (!q || [nameOf(v), v.ip, placeOf(v.intel), v.intel?.data.isp, deviceOf(v), v.last_path].join(" ").toLowerCase().includes(q))
    );
  }, [rows, query, filter]);

  if (open !== null) return <Detail key={open} id={open} onBack={back} onOpen={setOpen} />;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className={`rounded-full px-3 py-1.5 text-sm ${filter === f.id ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"}`}
          >
            {f.label} {rows ? rows.filter(f.test).length : ""}
          </button>
        ))}
        <div className="relative ml-auto">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search users" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Alias, IP, city, provider…" className="h-10 w-64 rounded-xl border-2 bg-card pl-9" />
        </div>
        <Button variant="outline" size="icon" className="h-10 w-10 rounded-xl" title="Refresh" onClick={load} disabled={loading}>
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
        </Button>
      </div>
      {rows && total > rows.length && (
        <p className="mb-4 text-sm text-muted-foreground">Showing the {rows.length} most recent of {total} users.</p>
      )}

      {!rows ? (
        loading ? <Spinner /> : <p className="py-16 text-center text-muted-foreground">Could not load the users.</p>
      ) : shown.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-muted-foreground">
          <Users className="mb-3 h-12 w-12 opacity-40" />
          {rows.length ? "Nothing matches." : "Nobody has been logged yet."}
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((v) => (
            <li key={v.id}>
              <button
                onClick={() => setOpen(v.id)}
                className={`h-full w-full rounded-2xl border-2 border-border bg-card p-4 text-left transition-colors hover:border-primary/60 ${v.ignored ? "opacity-60" : ""}`}
              >
                <div className="flex items-baseline gap-2">
                  <span className="min-w-0 flex-1 truncate font-semibold">{nameOf(v)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">{relative(v.last_seen)}</span>
                </div>
                <div className="mt-1 flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin size={13} className="shrink-0" />
                  <span className="truncate">{placeOf(v.intel)}{v.intel?.data.isp ? ` · ${v.intel.data.isp}` : ""}</span>
                </div>
                <div className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Monitor size={13} className="shrink-0" />
                  <span className="truncate">{deviceOf(v)}</span>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5"><Tags v={v} /></div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
                  <span>{v.visits} visit{v.visits === 1 ? "" : "s"}</span>
                  <span>{v.page_views} page{v.page_views === 1 ? "" : "s"}</span>
                  <span className="font-mono">{v.ip}</span>
                  {v.last_path && <span className="truncate font-mono">{v.last_path}</span>}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
