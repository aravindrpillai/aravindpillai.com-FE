import { useCallback, useEffect, useMemo, useState } from "react";
import { Globe, Loader2, Mail, RefreshCw, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { fmtDate, panelApi, relative, type ContactMessage } from "@/lib/panelApi";
import { usePanel } from "./context";

export default function ContactTab() {
  const { token, fail } = usePanel();
  const [rows, setRows] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [pending, setPending] = useState<number[] | null>(null); // ids awaiting delete confirmation
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const fresh = await panelApi.contactMessages(token);
      const ids = new Set(fresh.map((m) => m.id));
      setRows(fresh);
      setSelected((s) => new Set([...s].filter((id) => ids.has(id))));
    } catch (e) {
      fail(e, "Failed to load messages");
    } finally {
      setLoading(false);
    }
  }, [token, fail]);

  useEffect(() => {
    load();
  }, [load]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((m) => [m.name, m.email, m.message, m.ip].some((v) => v.toLowerCase().includes(q))) : rows;
  }, [rows, query]);

  const allShownSelected = shown.length > 0 && shown.every((m) => selected.has(m.id));

  const setMany = (ids: number[], on: boolean) =>
    setSelected((s) => {
      const n = new Set(s);
      for (const id of ids) {
        if (on) n.add(id);
        else n.delete(id);
      }
      return n;
    });

  async function confirmDelete() {
    if (!pending) return;
    setDeleting(true);
    try {
      if (pending.length === 1) await panelApi.deleteContact(token, pending[0]);
      else await panelApi.deleteContactMany(token, pending);
      const gone = new Set(pending);
      setRows((r) => r.filter((m) => !gone.has(m.id)));
      setMany(pending, false);
      toast.success(pending.length === 1 ? "Message deleted" : `${pending.length} messages deleted`);
      setPending(null);
    } catch (e) {
      fail(e, "Delete failed");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div>
      <div className="flex flex-col sm:flex-row gap-3 mb-4">
        <div className="relative flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, message, IP…"
            className="pl-9 h-11 rounded-xl border-2 bg-card"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="icon" className="h-11 w-11 rounded-xl" title="Refresh" onClick={load} disabled={loading}>
            <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          </Button>
          {selected.size > 0 && (
            <Button className="h-11 rounded-xl gap-2 bg-red-600 text-white hover:bg-red-700" onClick={() => setPending([...selected])}>
              <Trash2 size={16} /> Delete {selected.size}
            </Button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-4 text-sm text-muted-foreground">
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <Checkbox checked={allShownSelected} onCheckedChange={(v) => setMany(shown.map((m) => m.id), v === true)} />
          Select all shown
        </label>
        <span>·</span>
        <span>
          {shown.length} of {rows.length} messages
        </span>
      </div>

      {loading && rows.length === 0 ? (
        <div className="flex justify-center py-20">
          <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
        </div>
      ) : shown.length === 0 ? (
        <p className="text-center text-muted-foreground py-16">No messages found.</p>
      ) : (
        <ul className="space-y-3">
          {shown.map((m) => (
            <li
              key={m.id}
              className={`rounded-2xl border-2 bg-card p-4 transition-colors ${selected.has(m.id) ? "border-primary/60" : "border-border"}`}
            >
              <div className="flex gap-3">
                <Checkbox className="mt-1" checked={selected.has(m.id)} onCheckedChange={(v) => setMany([m.id], v === true)} />
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="font-semibold break-words min-w-0">{m.name}</span>
                    <a
                      href={`mailto:${encodeURIComponent(m.email).replace("%40", "@")}`}
                      className="inline-flex min-w-0 items-center gap-1 text-sm text-primary hover:underline break-all"
                    >
                      <Mail size={13} className="shrink-0" /> {m.email}
                    </a>
                  </div>
                  <p className="mt-2 whitespace-pre-wrap break-words text-[15px] leading-relaxed">{m.message}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span title={relative(m.time)}>{fmtDate(m.time)}</span>
                    {m.ip && (
                      <span className="inline-flex items-center gap-1">
                        <Globe size={12} /> {m.ip}
                      </span>
                    )}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 rounded-xl text-muted-foreground hover:text-red-600 hover:bg-red-50"
                  title="Delete"
                  onClick={() => setPending([m.id])}
                >
                  <Trash2 size={16} />
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <AlertDialog open={!!pending} onOpenChange={(o) => !o && !deleting && setPending(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {pending?.length === 1 ? "Delete this message?" : `Delete ${pending?.length ?? ""} messages?`}
            </AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deleting}
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              {deleting && <Loader2 size={16} className="mr-2 animate-spin" />}
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
