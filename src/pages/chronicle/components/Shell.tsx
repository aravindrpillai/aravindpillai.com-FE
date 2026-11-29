import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Inbox, Landmark } from "lucide-react";
import { isChronicleOwner } from "@/lib/chronicleApi";
import SearchBox from "./SearchBox";

export function Logo({ big = false }: { big?: boolean }) {
  return (
    <Link to="/chronicle" className="flex items-center gap-2 font-display font-bold tracking-tight">
      <Landmark className={big ? "h-10 w-10 text-primary" : "h-6 w-6 text-primary"} />
      <span className={big ? "text-5xl md:text-6xl" : "text-xl"}>
        Chron<span className="text-gradient">icle</span>
      </span>
    </Link>
  );
}

/** Page frame: logo + compact search on top, disclaimer at the bottom. */
export default function Shell({ children, query = "", search = true }: { children: ReactNode; query?: string; search?: boolean }) {
  const owner = isChronicleOwner();
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center gap-4 px-4 py-3 md:gap-8">
          <Logo />
          <div className="flex-1">{search && <div className="max-w-2xl"><SearchBox initial={query} size="sm" /></div>}</div>
          <Link
            to="/chronicle/inbox"
            className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <Inbox className="h-4 w-4" /> {owner ? "Inbox" : "Archivist"}
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
      <Footer />
    </div>
  );
}

export function Footer() {
  return (
    <footer className="border-t border-border py-6 text-center text-xs text-muted-foreground">
      AI-assisted research archive. Every verdict and summary cites its sources — read them before you rely on a claim.
      People are described by their documented legal status; an allegation is not a finding.
    </footer>
  );
}
