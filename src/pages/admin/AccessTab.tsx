/**
 * Admin panel -> Access: who may use Stocks, Fact Check, Exam Prep and Resolver (the shared Google sign-in).
 *
 * Anyone with a Google account is added here automatically on their first sign-in, with every app (no expiry) and
 * the default daily minutes (backend env ACCESS_DEFAULT_DAILY_MINUTES, 30). Per person the admin sets:
 *   - each app: on/off and its own expiry (never, or a date)
 *   - the daily limit (shared by the apps; or unlimited) and resets today's minutes
 *   - Block: shuts them out of every app at once
 *   - Stocks owner
 * People can also be added by email before their first sign-in.
 *
 * QuickChat and Anonymous are not managed here; they keep their own access.
 */
import { useCallback, useEffect, useState } from "react";
import { Ban, Loader2, LogOut, Pencil, Plus, RefreshCw, RotateCcw, Trash2, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  fmtDate, panelApi, relative,
  type AccessAppId, type AccessUser, type AccessUserUpdate, type AccessUsers, type Expiry,
} from "@/lib/panelApi";
import { usePanel } from "./context";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type AppInfo = AccessUsers["apps"][number];

function minutesText(m: number) {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} h ${m % 60} min` : `${h} h`;
}

// ---------------------------------------------------------------- per-app access (on/off + expiry)
interface AppRow {
  on: boolean;
  date: string; // "" = never expires; else YYYY-MM-DD (access ends at the end of that day, local time)
}
type AppRows = Record<string, AppRow>;

const pad = (n: number) => String(n).padStart(2, "0");
const toDateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const endOfDay = (date: string) => new Date(`${date}T23:59:59`);
const inDays = (days: number) => toDateInput(new Date(Date.now() + days * 86400000));

function rowsFor(apps: AppInfo[], user?: AccessUser): AppRows {
  const rows: AppRows = {};
  for (const a of apps) {
    const acc = user?.app_access.find((x) => x.id === a.id);
    rows[a.id] = {
      on: user ? !!acc?.enabled : true,
      date: acc?.expires_at ? toDateInput(new Date(acc.expires_at)) : "",
    };
  }
  return rows;
}

/** Apps ticked + the expiries that changed (unchanged ones are not sent, so an already-past date stays as it is). */
function toUpdate(rows: AppRows, before: AppRows): { apps: AccessAppId[]; app_expiry: Partial<Record<AccessAppId, Expiry>> } | string {
  const apps: AccessAppId[] = [];
  const app_expiry: Partial<Record<AccessAppId, Expiry>> = {};
  for (const [id, r] of Object.entries(rows)) {
    if (r.on) apps.push(id as AccessAppId);
    if (r.date === before[id]?.date) continue;
    if (!r.date) app_expiry[id as AccessAppId] = { mode: "never" };
    else {
      const at = endOfDay(r.date);
      if (Number.isNaN(at.getTime()) || at.getTime() <= Date.now()) return "Pick an expiry date in the future";
      app_expiry[id as AccessAppId] = { mode: "at", at: at.toISOString() };
    }
  }
  return { apps, app_expiry };
}

function AppAccessEditor({ apps, rows, onChange }: { apps: AppInfo[]; rows: AppRows; onChange: (r: AppRows) => void }) {
  const set = (id: string, patch: Partial<AppRow>) => onChange({ ...rows, [id]: { ...rows[id], ...patch } });
  return (
    <div className="divide-y divide-border rounded-xl border">
      {apps.map((a) => {
        const r = rows[a.id];
        if (!r) return null;
        const past = !!r.date && endOfDay(r.date).getTime() <= Date.now();
        return (
          <div key={a.id} className="space-y-2 p-3">
            <label className="flex items-center justify-between gap-3">
              <span className="font-medium">{a.label}</span>
              <Switch checked={r.on} onCheckedChange={(v) => set(a.id, { on: v })} />
            </label>
            {r.on && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 text-xs text-muted-foreground">Expires</span>
                <button
                  type="button"
                  onClick={() => set(a.id, { date: "" })}
                  className={`rounded-full border px-2.5 py-1 text-xs ${!r.date ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}
                >
                  Never
                </button>
                {[["1 week", 7], ["1 month", 30], ["3 months", 91], ["1 year", 365]].map(([l, d]) => (
                  <button key={l} type="button" onClick={() => set(a.id, { date: inDays(d as number) })}
                    className="rounded-full border border-border px-2.5 py-1 text-xs hover:bg-muted">
                    {l}
                  </button>
                ))}
                <Input
                  type="date"
                  value={r.date}
                  min={toDateInput(new Date())}
                  onChange={(e) => set(a.id, { date: e.target.value })}
                  className="h-8 w-40 rounded-lg text-xs"
                />
                {past && <span className="text-xs text-amber-700">expired</span>}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------- daily limit
interface LimitState {
  unlimited: boolean;
  minutes: string;
}

function toMinutes(s: LimitState): number | null | "invalid" {
  if (s.unlimited) return null;
  if (!/^\d+$/.test(s.minutes.trim())) return "invalid";
  const n = Number(s.minutes);
  return n > 1440 ? "invalid" : n;
}

function LimitPicker({ value, onChange }: { value: LimitState; onChange: (v: LimitState) => void }) {
  return (
    <div className="space-y-2">
      <label className="flex items-center gap-3 text-sm">
        <Switch checked={value.unlimited} onCheckedChange={(v) => onChange({ ...value, unlimited: v })} />
        Unlimited
      </label>
      {!value.unlimited && (
        <div className="flex flex-wrap items-center gap-2">
          <Input
            inputMode="numeric"
            value={value.minutes}
            onChange={(e) => onChange({ ...value, minutes: e.target.value.replace(/\D/g, "") })}
            className="h-10 w-24 rounded-xl"
          />
          <span className="text-sm text-muted-foreground">minutes a day</span>
          {[15, 30, 60, 120, 240].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChange({ ...value, minutes: String(m) })}
              className={`rounded-full border px-2.5 py-1 text-xs ${value.minutes === String(m) ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-muted"}`}
            >
              {minutesText(m)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function BlockSwitch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className={`flex items-center justify-between rounded-xl border p-3 ${value ? "border-red-300 bg-red-50/60 dark:bg-red-950/20" : ""}`}>
      <span>
        <span className="font-medium">Blocked</span>
        <span className="block text-xs text-muted-foreground">Shut out of every app at once, and can't sign in.</span>
      </span>
      <Switch checked={value} onCheckedChange={onChange} />
    </label>
  );
}

function OwnerSwitch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between rounded-xl border p-3">
      <span>
        <span className="font-medium">Stocks owner</span>
        <span className="block text-xs text-muted-foreground">Can delete runs and approve the tracker's learning changes.</span>
      </span>
      <Switch checked={value} onCheckedChange={onChange} />
    </label>
  );
}

// ---------------------------------------------------------------- add by email
function NewUserForm({ apps, defaultMinutes, onCreated, onCancel }: {
  apps: AppInfo[]; defaultMinutes: number; onCreated: (u: AccessUser) => void; onCancel: () => void;
}) {
  const { token, fail } = usePanel();
  const [email, setEmail] = useState("");
  const [rows, setRows] = useState<AppRows>(() => rowsFor(apps));
  const [limit, setLimit] = useState<LimitState>({ unlimited: false, minutes: String(defaultMinutes) });
  const [owner, setOwner] = useState(false);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!EMAIL_RE.test(em)) return toast.error("Enter the person's Google email address");
    const minutes = toMinutes(limit);
    if (minutes === "invalid") return toast.error("Daily minutes must be 0 to 1440");
    const access = toUpdate(rows, rowsFor(apps));
    if (typeof access === "string") return toast.error(access);
    setBusy(true);
    try {
      const body: { email: string } & AccessUserUpdate = { email: em, ...access, daily_minutes: minutes };
      if (owner && access.apps.includes("stocks")) body.stocks = { is_owner: true };
      const created = await panelApi.createAccessUser(token, body);
      toast.success(`${created.email} added. They sign in with Google.`);
      onCreated(created);
    } catch (err) {
      fail(err, "Failed to add");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mb-6 space-y-5 rounded-2xl border-2 border-primary/40 bg-card p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-semibold">Add someone before they sign in</h2>
        <p className="text-sm text-muted-foreground">Optional: anyone with Google is added automatically on first sign-in.</p>
      </div>
      <div className="space-y-2">
        <Label>Google email</Label>
        <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@gmail.com"
          autoFocus autoCapitalize="none" className="h-10 max-w-sm rounded-xl" />
      </div>
      <div className="space-y-2">
        <Label>Apps</Label>
        <AppAccessEditor apps={apps} rows={rows} onChange={setRows} />
      </div>
      <div className="space-y-2">
        <Label>Daily limit</Label>
        <LimitPicker value={limit} onChange={setLimit} />
      </div>
      {rows.stocks?.on && <OwnerSwitch value={owner} onChange={setOwner} />}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy} className="gap-2 rounded-xl">
          {busy && <Loader2 size={16} className="animate-spin" />} Add
        </Button>
      </div>
    </form>
  );
}

// ---------------------------------------------------------------- edit dialog
function EditUserDialog({ user, apps, onClose, onSaved }: {
  user: AccessUser | null; apps: AppInfo[]; onClose: () => void; onSaved: (u: AccessUser) => void;
}) {
  const { token, fail } = usePanel();
  const [rows, setRows] = useState<AppRows>({});
  const [before, setBefore] = useState<AppRows>({});
  const [limit, setLimit] = useState<LimitState>({ unlimited: false, minutes: "30" });
  const [own, setOwn] = useState<Partial<Record<AccessAppId, LimitState>>>({});  // apps with their own limit
  const [blocked, setBlocked] = useState(false);
  const [owner, setOwner] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user) return;
    const r = rowsFor(apps, user);
    setRows(r);
    setBefore(r);
    setLimit({ unlimited: user.daily_minutes === null, minutes: String(user.daily_minutes ?? 30) });
    setOwn(Object.fromEntries(apps.filter((a) => user.app_usage[a.id]).map((a) => {
      const m = user.app_usage[a.id]!.limit_minutes;
      return [a.id, { unlimited: m === null, minutes: String(m ?? a.own_minutes ?? 20) }];
    })));
    setBlocked(user.blocked);
    setOwner(!!user.stocks?.is_owner);
  }, [user, apps]);

  const save = async () => {
    if (!user) return;
    const minutes = toMinutes(limit);
    if (minutes === "invalid") return toast.error("Daily minutes must be 0 to 1440");
    const app_minutes: AccessUserUpdate["app_minutes"] = {};
    for (const [id, state] of Object.entries(own) as [AccessAppId, LimitState][]) {
      const m = toMinutes(state);
      if (m === "invalid") return toast.error("Daily minutes must be 0 to 1440");
      if (m !== user.app_usage[id]?.limit_minutes) app_minutes[id] = m;  // unchanged: keeps following the default
    }
    const access = toUpdate(rows, before);
    if (typeof access === "string") return toast.error(access);
    setBusy(true);
    try {
      const body: AccessUserUpdate = { ...access, daily_minutes: minutes, app_minutes, blocked };
      if (rows.stocks?.on || user.stocks) body.stocks = { is_owner: owner };
      onSaved(await panelApi.updateAccessUser(token, user.id, body));
      toast.success("Saved");
    } catch (err) {
      fail(err, "Save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!user} onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-2xl sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{user?.name || user?.email}</DialogTitle>
          <DialogDescription>{user?.email}</DialogDescription>
        </DialogHeader>
        <div className="space-y-5">
          <BlockSwitch value={blocked} onChange={setBlocked} />
          <div className="space-y-2">
            <Label>Apps and when each one expires</Label>
            <AppAccessEditor apps={apps} rows={rows} onChange={setRows} />
          </div>
          <div className="space-y-2">
            <Label>Daily limit (shared by their apps)</Label>
            <LimitPicker value={limit} onChange={setLimit} />
          </div>
          {apps.filter((a) => rows[a.id]?.on && own[a.id]).map((a) => (
            <div key={a.id} className="space-y-2">
              <Label>Daily limit for {a.label} (counted separately)</Label>
              <LimitPicker value={own[a.id]!} onChange={(v) => setOwn((o) => ({ ...o, [a.id]: v }))} />
            </div>
          ))}
          {rows.stocks?.on && <OwnerSwitch value={owner} onChange={setOwner} />}
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy} className="gap-2">
            {busy && <Loader2 size={16} className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---------------------------------------------------------------- row bits
function AppsCell({ u }: { u: AccessUser }) {
  const given = u.app_access.filter((a) => a.enabled);
  if (!given.length) return <span className="text-xs text-muted-foreground">none</span>;
  return (
    <div className="flex flex-wrap gap-1">
      {given.map((a) => (
        <span
          key={a.id}
          title={a.expires_at ? `${a.expired ? "Expired" : "Expires"} ${fmtDate(a.expires_at)}` : "No expiry"}
          className={`rounded px-1.5 py-0.5 text-xs ${a.expired ? "bg-amber-100 text-amber-800 line-through" : "bg-muted"}`}
        >
          {a.label}
          {a.expires_at && !a.expired && <span className="text-muted-foreground"> · {relative(a.expires_at)}</span>}
        </span>
      ))}
    </div>
  );
}

function UsageCell({ usage }: { usage: AccessUser["usage"] }) {
  const { used_minutes: used, limit_minutes: limit } = usage;
  if (limit === null) return <span className="text-muted-foreground">{minutesText(used)} · no limit</span>;
  const pct = limit === 0 ? 100 : Math.min(100, Math.round((used / limit) * 100));
  return (
    <div className="min-w-[8rem]">
      <div className={`text-sm ${usage.limit_reached ? "font-medium text-amber-700" : ""}`}>
        {minutesText(used)} / {minutesText(limit)}
      </div>
      <div className="mt-1 h-1.5 w-full rounded-full bg-muted">
        <div className={`h-1.5 rounded-full ${usage.limit_reached ? "bg-amber-500" : "bg-primary"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- tab
export default function AccessTab() {
  const { token, fail } = usePanel();
  const [data, setData] = useState<AccessUsers | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<AccessUser | null>(null);
  const [deleting, setDeleting] = useState<AccessUser | null>(null);
  const [busyDelete, setBusyDelete] = useState(false);
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await panelApi.accessUsers(token));
    } catch (e) {
      fail(e, "Failed to load users");
    } finally {
      setLoading(false);
    }
  }, [token, fail]);

  useEffect(() => {
    load();
  }, [load]);

  const replace = (u: AccessUser) =>
    setData((d) => d && { ...d, users: [...d.users.filter((x) => x.id !== u.id), u].sort((a, b) => a.email.localeCompare(b.email)) });

  const act = async (u: AccessUser, body: AccessUserUpdate, message: string) => {
    try {
      replace(await panelApi.updateAccessUser(token, u.id, body));
      toast.success(message);
    } catch (e) {
      fail(e);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusyDelete(true);
    try {
      await panelApi.deleteAccessUser(token, deleting.id);
      setData((d) => d && { ...d, users: d.users.filter((x) => x.id !== deleting.id) });
      toast.success("Deleted");
      setDeleting(null);
    } catch (e) {
      fail(e, "Delete failed");
    } finally {
      setBusyDelete(false);
    }
  };

  const apps = data?.apps ?? [];
  const q = query.trim().toLowerCase();
  const users = (data?.users ?? []).filter((u) => !q || u.email.includes(q) || u.name.toLowerCase().includes(q));

  return (
    <div>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
        <p className="flex-1 text-sm text-muted-foreground">
          People sign in with Google on Stocks, Fact Check, Exam Prep and Resolver. Anyone with a Google account is added
          here on first sign-in with every app and{" "}
          <strong className="text-foreground">{minutesText(data?.default_daily_minutes ?? 30)} a day</strong>, shared by the apps
          (resets at midnight UTC).{" "}
          {apps.filter((a) => a.own_minutes !== null).map((a) => `${a.label} has its own ${minutesText(a.own_minutes!)} a day. `)}
          Use Edit to set each app's expiry or the daily limit, or Block to shut someone out.
          QuickChat and Anonymous are separate.
        </p>
        <div className="flex gap-2">
          <Button variant="outline" size="icon" className="h-10 w-10 rounded-xl" title="Refresh" onClick={load} disabled={loading}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </Button>
          {!creating && data && (
            <Button className="h-10 gap-2 rounded-xl" onClick={() => setCreating(true)}>
              <Plus size={16} /> Add by email
            </Button>
          )}
        </div>
      </div>

      {creating && data && (
        <NewUserForm
          apps={apps}
          defaultMinutes={data.default_daily_minutes}
          onCancel={() => setCreating(false)}
          onCreated={(u) => {
            replace(u);
            setCreating(false);
          }}
        />
      )}

      {(data?.users.length ?? 0) > 8 && (
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search email or name"
          className="mb-3 h-10 max-w-sm rounded-xl" />
      )}

      {loading && !data ? (
        <div className="flex justify-center py-20">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : users.length === 0 ? (
        <div className="flex flex-col items-center py-16 text-muted-foreground">
          <UserRound className="mb-3 h-12 w-12 opacity-40" />
          {q ? "No one matches." : "No one has signed in yet."}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border-2 border-border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-4 py-3">Person</th>
                <th className="px-4 py-3">Apps</th>
                <th className="px-4 py-3">Today</th>
                <th className="px-4 py-3">Last sign-in</th>
                <th className="px-4 py-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((u) => (
                <tr key={u.id} className={u.blocked ? "bg-red-50/50 dark:bg-red-950/10" : "hover:bg-muted/40"}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      {u.picture ? (
                        <img src={u.picture} alt="" referrerPolicy="no-referrer" className="h-8 w-8 shrink-0 rounded-full" />
                      ) : (
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-muted"><UserRound size={16} /></span>
                      )}
                      <div className="min-w-0">
                        <div className="font-medium">
                          {u.name || u.email}
                          {u.blocked && <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700">Blocked</span>}
                          {u.stocks?.is_owner && <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Stocks owner</span>}
                        </div>
                        {u.name && <div className="text-xs text-muted-foreground">{u.email}</div>}
                        {!u.google_linked && <div className="text-xs text-amber-700">Added by email · not signed in yet</div>}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3"><AppsCell u={u} /></td>
                  <td className="space-y-2 px-4 py-3">
                    <UsageCell usage={u.usage} />
                    {apps.filter((a) => u.app_usage[a.id]).map((a) => (
                      <div key={a.id}>
                        <div className="text-xs text-muted-foreground">{a.label}</div>
                        <UsageCell usage={u.app_usage[a.id]!} />
                      </div>
                    ))}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-muted-foreground" title={fmtDate(u.last_login_at)}>
                    {u.last_login_at ? relative(u.last_login_at) : "—"}
                  </td>
                  <td className="whitespace-nowrap px-2 py-2 text-right">
                    <Button variant="outline" size="sm" className="mr-1 gap-1 rounded-xl" onClick={() => setEditing(u)}>
                      <Pencil size={14} /> Edit
                    </Button>
                    <Button variant="ghost" size="icon" className={`rounded-xl ${u.blocked ? "text-red-600" : ""}`}
                      title={u.blocked ? "Unblock" : "Block"}
                      onClick={() => act(u, { blocked: !u.blocked }, u.blocked ? `${u.email} unblocked` : `${u.email} blocked`)}>
                      <Ban size={16} />
                    </Button>
                    <Button variant="ghost" size="icon" className="rounded-xl" title="Reset today's minutes"
                      disabled={u.usage.used_minutes === 0 && Object.values(u.app_usage).every((x) => x.used_minutes === 0)}
                      onClick={() => act(u, { reset_usage: true }, `${u.email}: today's minutes reset`)}>
                      <RotateCcw size={16} />
                    </Button>
                    <Button variant="ghost" size="icon" className="rounded-xl" title="Sign out everywhere"
                      onClick={() => act(u, { sign_out: true }, `${u.email} signed out everywhere`)}>
                      <LogOut size={16} />
                    </Button>
                    <Button variant="ghost" size="icon" className="rounded-xl text-muted-foreground hover:bg-red-50 hover:text-red-600"
                      title="Delete" onClick={() => setDeleting(u)}>
                      <Trash2 size={16} />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <EditUserDialog
        user={editing}
        apps={apps}
        onClose={() => setEditing(null)}
        onSaved={(u) => {
          replace(u);
          setEditing(null);
        }}
      />

      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && !busyDelete && setDeleting(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              They are signed out at once and their Stocks settings are removed. If they sign in with Google again they are
              added back with the defaults; to keep them out, Block them instead.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busyDelete}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={busyDelete}
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              {busyDelete && <Loader2 size={16} className="mr-2 animate-spin" />} Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
