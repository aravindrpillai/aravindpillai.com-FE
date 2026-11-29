import { useRef, useState } from "react";
import { FileUp, Link2, Loader2, StickyNote, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { chronicleApi, ChronicleHttpError } from "@/lib/chronicleApi";
import { formatBytes } from "../format";

const ACCEPT = "image/*,video/*,audio/*,.pdf,.docx,.txt,.md,.csv,.json,.html,.htm,.heic";

/** Drop anything: files (screenshots, PDFs, videos), pasted text, links. */
export default function UploadPanel({ onUploaded, onAuthError }: { onUploaded: () => void; onAuthError: () => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [text, setText] = useState("");
  const [urls, setUrls] = useState("");
  const [note, setNote] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const [progress, setProgress] = useState<number | null>(null);
  const [drag, setDrag] = useState(false);

  const add = (list: FileList | null) => {
    if (!list) return;
    setFiles((prev) => [...prev, ...Array.from(list)].slice(0, 50));
    if (inputRef.current) inputRef.current.value = "";
  };

  const submit = async () => {
    if (!files.length && !text.trim() && !urls.trim()) {
      toast.error("Add a file, some text or a link");
      return;
    }
    setProgress(0);
    try {
      const res = await chronicleApi.addItems({ files, text, urls, note, isPublic }, setProgress);
      const n = res.created.length;
      if (n) toast.success(`${n} item${n > 1 ? "s" : ""} added — processing in the background`);
      if (res.duplicates.length) toast.info(`${res.duplicates.length} already in the archive (skipped)`);
      setFiles([]);
      setText("");
      setUrls("");
      setNote("");
      onUploaded();
    } catch (e) {
      if (e instanceof ChronicleHttpError && e.status === 401) onAuthError();
      toast.error((e as Error).message);
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <div
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); if (!busy) add(e.dataTransfer.files); }}
        onClick={() => !busy && inputRef.current?.click()}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors ${
          drag ? "border-primary bg-primary/5" : "border-border hover:border-primary/60"
        }`}
      >
        <FileUp className="h-8 w-8 text-primary" />
        <p className="font-medium">Drop screenshots, articles, PDFs, videos or audio — or click to choose</p>
        <p className="text-xs text-muted-foreground">Originals are stored in S3. Each item is read, translated, fact-checked and linked to events.</p>
        <input ref={inputRef} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => add(e.target.files)} />
      </div>

      {!!files.length && (
        <div className="mt-3 space-y-1.5">
          {files.map((f, i) => (
            <div key={`${f.name}-${i}`} className="flex items-center gap-2 rounded-lg bg-muted/60 px-3 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              <span className="text-xs text-muted-foreground">{formatBytes(f.size)}</span>
              {!busy && (
                <button onClick={() => setFiles((p) => p.filter((_, j) => j !== i))} className="text-muted-foreground hover:text-destructive">
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 grid gap-3 md:grid-cols-2">
        <label className="block">
          <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><StickyNote className="h-3.5 w-3.5" /> Paste text</span>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder="A forwarded message, a quote, an article you copied…" disabled={busy} />
        </label>
        <label className="block">
          <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-muted-foreground"><Link2 className="h-3.5 w-3.5" /> Links (one per line)</span>
          <Textarea value={urls} onChange={(e) => setUrls(e.target.value)} rows={4} placeholder="https://…" disabled={busy} />
        </label>
      </div>
      <label className="mt-3 block">
        <span className="mb-1 block text-xs font-semibold text-muted-foreground">Your note (context — where you found it, what it is about). Not treated as a claim.</span>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} disabled={busy} />
      </label>

      <div className="mt-4 flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={isPublic} onCheckedChange={setIsPublic} disabled={busy} />
          Show in public search (summary only — your files stay private)
        </label>
        <Button onClick={submit} disabled={busy} className="ml-auto gap-2 rounded-xl">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
          {busy ? `Uploading ${progress}%` : "Add to archive"}
        </Button>
      </div>
      {busy && <Progress value={progress ?? 0} className="mt-3 h-1.5" />}
    </div>
  );
}
