import { useEffect, useRef, useState } from "react";
import { FolderOutput, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { deriveKeys, decryptFile, decryptMessage, type QChatKeys } from "@/lib/qchatCrypto";
import { resolveMime } from "@/lib/mediaTypes";

interface TransferFile {
  key: string;
  size: number; // encrypted size
  meta: string | null; // encrypted {"t","mime","name","size"}
  transferred: boolean;
}

interface Result {
  folder: string;
  copied: number;
  skipped: number; // already transferred earlier
  wrongCode: number;
  failed: number;
  cancelled: boolean;
  error?: string; // stopped early
}

/** Request to the QuickChat admin API with the admin password attached. */
export type AdminFetch = (path: string, init?: RequestInit) => Promise<Response>;

const messageOf = async (resp: Response) => {
  const json = await resp.json().catch(() => ({}));
  return json?.messages?.[0] ?? json?.detail ?? `Request failed (${resp.status})`;
};

/** Original name + type, or null when this code can't read them. */
const readMeta = async (keys: QChatKeys, meta: string | null) => {
  if (!meta) return { name: "file", mime: "" }; // uploaded before names were kept: just try the file
  try {
    const m = JSON.parse(await decryptMessage(keys, meta));
    if (!m || typeof m !== "object") return null;
    const name = typeof m.name === "string" && m.name ? m.name : m.t === "img" ? "image" : "file";
    return { name, mime: resolveMime(typeof m.mime === "string" ? m.mime : "", name) };
  } catch {
    return null;
  }
};

export const TransferDialog = ({
  chat, adminFetch, keepAlive, onClose,
}: {
  chat: string;
  adminFetch: AdminFetch;
  keepAlive: () => void; // postpones the admin's inactivity sign-out while files are moving
  onClose: () => void;
}) => {
  const [code, setCode] = useState("");
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => () => abort.current?.abort(), []);

  useEffect(() => {
    if (!running) return;
    const timer = window.setInterval(keepAlive, 60_000);
    return () => window.clearInterval(timer);
  }, [running, keepAlive]);

  const start = async () => {
    if (code.length !== 4 || running) return;
    const controller = new AbortController();
    const { signal } = controller;
    abort.current = controller;
    const path = `${encodeURIComponent(chat)}/transfer/`;
    const r: Result = { folder: "", copied: 0, skipped: 0, wrongCode: 0, failed: 0, cancelled: false };
    setResult(null);
    setProgress(null);
    setRunning(true);
    try {
      const keys = await deriveKeys(code, chat);
      const list = await adminFetch(path, { signal });
      if (!list.ok) throw new Error(await messageOf(list));
      const { folder, files } = (await list.json()).data as { folder: string; files: TransferFile[] };
      r.folder = folder;
      const todo = files.filter((f) => !f.transferred);
      r.skipped = files.length - todo.length;
      setProgress({ done: 0, total: todo.length });

      // One at a time: a file can be 200 MB and is held in memory while it is decrypted.
      for (const [i, f] of todo.entries()) {
        if (signal.aborted) throw new DOMException("Aborted", "AbortError");
        try {
          const meta = await readMeta(keys, f.meta);
          if (!meta) {
            r.wrongCode++;
            continue;
          }
          const source = await adminFetch(`${path}?key=${encodeURIComponent(f.key)}`, { signal });
          if (source.status === 403) throw new Error("signed-out");
          if (!source.ok) {
            r.failed++;
            continue;
          }
          const encrypted = await source.blob();
          let plain: Blob;
          try {
            plain = await decryptFile(keys, encrypted);
          } catch {
            r.wrongCode++;
            continue;
          }
          const body = new FormData();
          body.append("key", f.key);
          body.append("name", meta.name);
          body.append("mime", meta.mime);
          body.append("file", plain, "file");
          const saved = await adminFetch(path, { method: "POST", body, signal });
          if (saved.status === 403) throw new Error("signed-out");
          if (saved.ok) r.copied++;
          else r.failed++;
        } catch (e) {
          if (signal.aborted) throw e;
          if (e instanceof Error && e.message === "signed-out") {
            throw new Error("Admin password no longer accepted, sign in again");
          }
          r.failed++; // network error on this file: carry on with the others
        } finally {
          setProgress({ done: i + 1, total: todo.length });
        }
      }
    } catch (e) {
      if (signal.aborted) r.cancelled = true;
      else r.error = e instanceof Error ? e.message : "Transfer failed";
    } finally {
      setCode("");
      setRunning(false);
      setResult(r);
    }
  };

  return (
    // While running, only Cancel closes it (not Escape or a click outside).
    <Dialog open onOpenChange={(open) => !open && !running && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Transfer files of "{chat}"</DialogTitle>
          <DialogDescription>
            Saves a decrypted copy of every file to <code>qchat-decrypted/{chat}/</code> in S3. Anyone with access to
            the bucket can open those copies. The encrypted originals stay where they are.
          </DialogDescription>
        </DialogHeader>

        <form
          id="qchat-transfer"
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            start();
          }}
        >
          <Label htmlFor="qchat-transfer-code">Chat password (4 digits)</Label>
          <Input
            id="qchat-transfer-code" type="password" inputMode="numeric" maxLength={4} autoComplete="off" autoFocus
            placeholder="••••" className="w-32 tracking-[0.5em] text-center text-lg font-mono"
            value={code} disabled={running}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 4))}
          />
          <p className="text-xs text-muted-foreground">
            Used in this browser to decrypt the files; it is not sent to the server.
          </p>
        </form>

        {running && (
          <div className="space-y-2" aria-live="polite">
            <Progress value={progress?.total ? (progress.done / progress.total) * 100 : 0} />
            <p className="text-sm text-muted-foreground">
              {progress ? `${progress.done} of ${progress.total} files` : "Preparing"} · keep this page open
            </p>
          </div>
        )}
        {result && <TransferResult r={result} />}

        <DialogFooter>
          <Button variant="outline" onClick={() => (running ? abort.current?.abort() : onClose())}>
            {running ? "Cancel" : "Close"}
          </Button>
          <Button type="submit" form="qchat-transfer" className="gap-2" disabled={running || code.length !== 4}>
            {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderOutput className="w-4 h-4" />} Transfer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

const count = (n: number) => `${n} file${n === 1 ? "" : "s"}`;

const TransferResult = ({ r }: { r: Result }) => {
  const nothing = !r.error && !r.cancelled && r.copied + r.skipped + r.wrongCode + r.failed === 0;
  return (
    <div className="space-y-1 text-sm" role="status">
      {r.error && <p className="text-destructive">{r.error}</p>}
      {r.cancelled && <p>Cancelled. Start again to continue with the remaining files.</p>}
      {nothing && <p>This chat has no files in S3.</p>}
      {r.copied > 0 && <p>{count(r.copied)} saved to <code>{r.folder}</code></p>}
      {r.skipped > 0 && <p className="text-muted-foreground">{count(r.skipped)} already transferred, skipped</p>}
      {r.wrongCode > 0 && (
        <p className="text-destructive">
          {count(r.wrongCode)} could not be decrypted with this password (wrong, or changed since the upload)
        </p>
      )}
      {r.failed > 0 && <p className="text-destructive">{count(r.failed)} failed. Start again to retry.</p>}
    </div>
  );
};
