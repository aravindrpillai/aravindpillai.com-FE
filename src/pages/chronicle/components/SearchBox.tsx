import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CalendarDays, MapPin, Search, Users, X } from "lucide-react";
import { chronicleApi, type Suggestion } from "@/lib/chronicleApi";

const suggestionPath = (s: Suggestion) => (s.type === "entity" ? `/chronicle/entity/${s.id}` : `/chronicle/event/${s.slug}`);

interface Props {
  initial?: string;
  size?: "lg" | "sm";
  autoFocus?: boolean;
}

/** Google-style search input with event, person and place suggestions. Enter -> /chronicle/search?q=... */
export default function SearchBox({ initial = "", size = "lg", autoFocus = false }: Props) {
  const navigate = useNavigate();
  const [q, setQ] = useState(initial);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => setQ(initial), [initial]);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setSuggestions([]);
      return;
    }
    const t = setTimeout(() => {
      chronicleApi.suggest(term).then(setSuggestions).catch(() => setSuggestions([]));
    }, 180);
    return () => clearTimeout(t);
  }, [q]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (!boxRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, []);

  const go = (term: string) => {
    const t = term.trim();
    if (t.length < 2) return;
    setOpen(false);
    navigate(`/chronicle/search?q=${encodeURIComponent(t)}`);
  };

  const big = size === "lg";
  return (
    <div ref={boxRef} className="relative w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (active >= 0 && suggestions[active]) {
            setOpen(false);
            navigate(suggestionPath(suggestions[active]));
          }
          else go(q);
        }}
        className={`flex items-center gap-3 rounded-full border border-border bg-card shadow-card transition-shadow focus-within:shadow-elevated hover:shadow-elevated ${
          big ? "px-6 py-4" : "px-4 py-2"
        } ${open && suggestions.length ? "rounded-b-none rounded-t-3xl" : ""}`}
      >
        <Search className={`${big ? "h-5 w-5" : "h-4 w-4"} shrink-0 text-muted-foreground`} />
        <input
          value={q}
          autoFocus={autoFocus}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, suggestions.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, -1));
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder="Search an event, person, place, party or claim — e.g. Babri Masjid"
          className={`min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/70 ${big ? "text-lg" : "text-sm"}`}
          aria-label="Search the archive"
        />
        {q && (
          <button type="button" onClick={() => setQ("")} className="text-muted-foreground hover:text-foreground" aria-label="Clear">
            <X className="h-4 w-4" />
          </button>
        )}
      </form>
      {open && suggestions.length > 0 && (
        <div className="absolute left-0 right-0 z-30 overflow-hidden rounded-b-3xl border border-t-0 border-border bg-card shadow-elevated">
          {suggestions.map((s, i) => (
            <button
              key={suggestionPath(s)}
              type="button"
              onMouseEnter={() => setActive(i)}
              onClick={() => {
                setOpen(false);
                navigate(suggestionPath(s));
              }}
              className={`flex w-full items-center gap-3 px-6 py-2.5 text-left text-sm ${i === active ? "bg-muted" : ""}`}
            >
              {s.type === "event" ? <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" />
                : s.kind === "place" ? <MapPin className="h-4 w-4 shrink-0 text-muted-foreground" />
                : <Users className="h-4 w-4 shrink-0 text-muted-foreground" />}
              <span className="flex-1 truncate">{s.title}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{s.type === "entity" ? s.kind : s.date_text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
