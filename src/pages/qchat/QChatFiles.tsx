/**
 * QuickChat files — /qchatfiles/:name/:sender
 *
 * Every file the chat has in S3, including files whose message was deleted and one-time
 * files that were already opened. Same chat code as /qchat/:name/:sender: the code is
 * stretched in the browser (qchatCrypto.deriveKeys), files are downloaded encrypted and
 * decrypted here, so the server still never sees a file or its name.
 *
 * Delete removes the file from S3 permanently (and its message from the chat, if it still exists).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft, Download, Eye, FileText, Image as ImageIcon, Loader2, Lock, RefreshCw, Search, Trash2, Video, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import ApiClient from "@/lib/api";
import { deriveKeys, decryptFile, decryptMessage, type QChatKeys } from "@/lib/qchatCrypto";
import { isHeicMime, heicToJpeg } from "@/lib/heic";
import { resolveMime, playbackMime } from "@/lib/mediaTypes";

const LIBRARY_PATH = import.meta.env.VITE_QUICK_CHAT_FILE_LIBRARY ?? "qchat/files/library/";

type Kind = "image" | "video" | "file";

interface ApiFile {
  key: string;
  sender: string;
  size: number; // encrypted size
  time: string | null;
  meta: string | null; // encrypted {"t","mime","name","size"}
  message_id: number | null;
  one_time: boolean | null;
}

interface FileRow extends ApiFile {
  name: string;
  mime: string;
  kind: Kind;
  plainSize?: number;
  readable: boolean; // meta decrypted with this code
}

const kindOf = (mime: string): Kind =>
  mime.startsWith("image/") ? "image" : mime.startsWith("video/") ? "video" : "file";

const formatSize = (bytes?: number) => {
  if (bytes === undefined) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

/** "29 Nov 2026, 12:27 PM" in the viewer's time zone. */
const formatDate = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
};

const KindIcon =({ kind, className }: { kind: Kind; className?: string }) =>
  kind === "image" ? <ImageIcon className={className} /> : kind === "video" ? <Video className={className} /> : <FileText className={className} />;

async function toRow(keys: QChatKeys, f: ApiFile): Promise<FileRow> {
  if (f.meta) {
    const plain = await decryptMessage(keys, f.meta);
    try {
      const meta = JSON.parse(plain);
      const name = typeof meta?.name === "string" ? meta.name : meta?.t === "img" ? "image" : "file";
      const mime = resolveMime(typeof meta?.mime === "string" ? meta.mime : "", meta?.t === "img" ? "" : name);
      return {
        ...f, name, mime, readable: true,
        kind: meta?.t === "img" ? "image" : kindOf(mime),
        plainSize: typeof meta?.size === "number" ? meta.size : undefined,
      };
    } catch {
      /* wrong / older code: fall through */
    }
  }
  return {
    ...f, mime: "", kind: "file", readable: false,
    name: f.meta ? "Name can't be decrypted with this code" : "Name not saved (uploaded before file names were kept)",
  };
}

const QChatFiles = () => {
  const { name, sender } = useParams();
  const navigate = useNavigate();

  const [keys, setKeys] = useState<QChatKeys | null>(null);
  const [codeDraft, setCodeDraft] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const codeInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<FileRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [viewer, setViewer] = useState<{ url: string; kind: Kind; name: string } | null>(null);

  const headers = useMemo(
    () => (keys && name ? { name, token: keys.token, sender: sender ?? "" } : null),
    [keys, name, sender]
  );

  const lock = useCallback((message?: string) => {
    setKeys(null);
    setFiles(null);
    setCodeError(message ?? null);
    setTimeout(() => codeInputRef.current?.focus(), 50);
  }, []);

  const load = useCallback(
    async (k: QChatKeys | null = keys) => {
      if (!k || !name) return;
      setLoading(true);
      setError(null);
      try {
        const resp = await fetch(ApiClient.buildFullUrl(LIBRARY_PATH), {
          credentials: "include",
          headers: { name, token: k.token, sender: sender ?? "" },
          cache: "no-store",
        });
        const json = await resp.json().catch(() => ({}));
        if (resp.status === 403) {
          lock(json?.detail || "Wrong code");
          return;
        }
        if (!resp.ok) {
          setError(json?.messages?.[0] || `Failed to load files (${resp.status})`);
          return;
        }
        setFiles(await Promise.all((json?.data?.files ?? []).map((f: ApiFile) => toRow(k, f))));
      } catch {
        setError("Network error");
      } finally {
        setLoading(false);
      }
    },
    [keys, name, sender, lock]
  );

  const unlock = async (value?: string) => {
    const v = (value ?? codeDraft).trim();
    if (!/^[0-9]{4}$/.test(v) || !name || unlocking) return;
    setUnlocking(true);
    setCodeError(null);
    try {
      const k = await deriveKeys(v, name);
      setCodeDraft("");
      setKeys(k);
      await load(k);
    } catch (e) {
      setCodeError(e instanceof Error ? e.message : "Could not unlock");
    } finally {
      setUnlocking(false);
    }
  };

  /** Download + decrypt one file; returns a Blob with a type the browser can render. */
  const fetchPlain = async (f: FileRow): Promise<Blob> => {
    if (!headers || !keys) throw new Error("locked");
    const url = ApiClient.buildFullUrl(`${LIBRARY_PATH}?key=${encodeURIComponent(f.key)}`);
    const resp = await fetch(url, { credentials: "include", headers, cache: "no-store" });
    if (resp.status === 403) {
      lock("Session ended, enter the code again");
      throw new Error("locked");
    }
    if (!resp.ok) throw new Error(resp.status === 404 ? "File not found" : `Download failed (${resp.status})`);
    let plain: Blob;
    try {
      plain = await decryptFile(keys, await resp.blob());
    } catch {
      throw new Error("Can't decrypt this file with the current chat code");
    }
    const type = f.kind === "file" ? "application/octet-stream" : playbackMime(f.mime);
    return new Blob([plain], { type });
  };

  const download = async (f: FileRow) => {
    setBusyKey(f.key);
    try {
      const blob = await fetchPlain(f);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = f.readable ? f.name : `${f.key.split("/").pop()?.replace(/\.bin$/, "") ?? "file"}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (e) {
      if (!(e instanceof Error && e.message === "locked")) alert(e instanceof Error ? e.message : "Download failed");
    } finally {
      setBusyKey(null);
    }
  };

  const view = async (f: FileRow) => {
    setBusyKey(f.key);
    try {
      let blob = await fetchPlain(f);
      if (isHeicMime(f.mime)) {
        try {
          blob = await heicToJpeg(blob);
        } catch {
          /* show the original */
        }
      }
      setViewer({ url: URL.createObjectURL(blob), kind: f.kind, name: f.name });
    } catch (e) {
      if (!(e instanceof Error && e.message === "locked")) alert(e instanceof Error ? e.message : "Could not open file");
    } finally {
      setBusyKey(null);
    }
  };

  const remove = async (f: FileRow) => {
    if (!headers) return;
    const extra = f.message_id ? "\n\nIts message will also be removed from the chat." : "";
    if (!window.confirm(`Permanently delete "${f.name}" from storage? This can't be undone.${extra}`)) return;
    setBusyKey(f.key);
    try {
      const resp = await fetch(ApiClient.buildFullUrl(`${LIBRARY_PATH}?key=${encodeURIComponent(f.key)}`), {
        credentials: "include",
        method: "DELETE",
        headers,
      });
      if (resp.status === 403) return lock("Session ended, enter the code again");
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) return alert(json?.messages?.[0] || "Delete failed");
      setFiles((prev) => prev?.filter((x) => x.key !== f.key) ?? null);
    } catch {
      alert("Network error");
    } finally {
      setBusyKey(null);
    }
  };

  const closeViewer = useCallback(() => {
    setViewer((v) => {
      if (v) URL.revokeObjectURL(v.url);
      return null;
    });
  }, []);

  useEffect(() => {
    if (!viewer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeViewer();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewer, closeViewer]);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!files) return [];
    return q ? files.filter((f) => f.name.toLowerCase().includes(q) || f.sender.includes(q)) : files;
  }, [files, filter]);

  const totalSize = useMemo(() => (files ?? []).reduce((n, f) => n + f.size, 0), [files]);

  // ---------------------------------------------------------------- code prompt
  if (!keys) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 px-4">
        <form
          className="w-full max-w-sm rounded-2xl bg-background border shadow-xl p-6 space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            unlock();
          }}
        >
          <div className="flex flex-col items-center gap-2 text-center">
            <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center">
              <Lock className="w-6 h-6 text-primary" />
            </div>
            <h1 className="text-lg font-semibold">Files · {name}</h1>
            <p className="text-sm text-muted-foreground">Enter the chat code to see its files.</p>
          </div>
          <input
            ref={codeInputRef}
            autoFocus
            value={codeDraft}
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={4}
            autoComplete="off"
            disabled={unlocking}
            onChange={(e) => {
              const v = e.target.value.replace(/\D/g, "").slice(0, 4);
              setCodeDraft(v);
              if (v.length === 4) unlock(v);
            }}
            placeholder="••••"
            className="w-full h-12 px-3 rounded-xl bg-muted/40 border text-center text-xl tracking-[0.6em] font-mono focus:outline-none focus:ring-1 focus:ring-ring"
          />
          {codeError && <p className="text-sm text-destructive text-center">{codeError}</p>}
          <div className="flex gap-2 justify-end">
            <Button type="button" variant="ghost" onClick={() => navigate(-1)}>
              Cancel
            </Button>
            <Button type="submit" disabled={codeDraft.length !== 4 || unlocking}>
              {unlocking ? <Loader2 className="w-4 h-4 animate-spin" /> : "Continue"}
            </Button>
          </div>
        </form>
      </div>
    );
  }

  // ---------------------------------------------------------------- file list
  return (
    <div className="min-h-screen bg-muted/30">
      <div className="max-w-4xl mx-auto px-3 sm:px-6 py-6 space-y-4">
        <header className="flex items-center gap-2">
          <Button asChild variant="ghost" size="icon" title="Back to chat">
            <Link to={`/qchat/${encodeURIComponent(name ?? "")}/${encodeURIComponent(sender ?? "")}`}>
              <ArrowLeft className="w-5 h-5" />
            </Link>
          </Button>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-semibold truncate">Files · {name}</h1>
            <p className="text-xs text-muted-foreground">
              {files ? `${files.length} file${files.length === 1 ? "" : "s"} · ${formatSize(totalSize)}` : "Loading…"}
            </p>
          </div>
          <Button variant="ghost" size="icon" title="Refresh" onClick={() => load()} disabled={loading}>
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </Button>
          <Button variant="outline" size="sm" className="gap-2" onClick={() => lock()}>
            <Lock className="w-4 h-4" /> Lock
          </Button>
        </header>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter by file name or sender"
            className="w-full h-10 pl-9 pr-3 rounded-xl bg-background border text-sm focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        {files === null && loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : shown.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-16">
            {files && files.length > 0 ? "No files match." : "No files in this chat."}
          </p>
        ) : (
          <ul className="rounded-2xl border bg-background divide-y overflow-hidden">
            {shown.map((f) => {
              const busy = busyKey === f.key;
              const canView = f.readable && (f.kind === "image" || f.kind === "video");
              return (
                <li key={f.key} className="flex items-center gap-3 px-3 sm:px-4 py-3">
                  <div className="w-10 h-10 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    <KindIcon kind={f.kind} className="w-5 h-5 text-muted-foreground" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div
                      className={`text-sm font-semibold break-all ${f.readable ? "" : "text-muted-foreground italic font-normal"}`}
                      title={f.name}
                    >
                      {f.name}
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      Uploaded by <span className="font-medium text-foreground">{f.sender}</span>
                      {f.time && (
                        <>
                          {" "}on <span className="font-medium text-foreground">{formatDate(f.time)}</span>
                        </>
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground flex flex-wrap gap-x-2 gap-y-0.5 mt-0.5">
                      <span>{formatSize(f.plainSize ?? f.size)}</span>
                      {f.one_time && <span className="text-amber-600">one-time</span>}
                      {f.message_id === null && <span>message deleted</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin mx-2" />
                    ) : (
                      <>
                        {canView && (
                          <Button variant="ghost" size="icon" title="View" onClick={() => view(f)}>
                            <Eye className="w-4 h-4" />
                          </Button>
                        )}
                        <Button variant="ghost" size="icon" title="Download" onClick={() => download(f)}>
                          <Download className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost" size="icon" title="Delete permanently"
                          className="text-destructive hover:text-destructive"
                          onClick={() => remove(f)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {viewer && (
        <div className="fixed inset-0 z-[9999] bg-black/90 flex flex-col" onClick={closeViewer}>
          <div className="flex items-center gap-2 p-3 text-white">
            <span className="flex-1 truncate text-sm">{viewer.name}</span>
            <button className="p-2 rounded-full hover:bg-white/10" onClick={closeViewer} title="Close">
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="flex-1 flex items-center justify-center p-3 min-h-0" onClick={(e) => e.stopPropagation()}>
            {viewer.kind === "video" ? (
              <video src={viewer.url} controls autoPlay className="max-w-full max-h-full" />
            ) : (
              <img src={viewer.url} alt={viewer.name} className="max-w-full max-h-full object-contain" />
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default QChatFiles;
