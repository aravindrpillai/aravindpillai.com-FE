import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Helmet } from "react-helmet";
import { motion } from "framer-motion";
import { Inbox } from "lucide-react";
import { chronicleApi, type Stats } from "@/lib/chronicleApi";
import { isChronicleOwner } from "@/lib/chronicleApi";
import SearchBox from "./components/SearchBox";
import { Footer, Logo } from "./components/Shell";

/** /chronicle - the Google-style landing page. */
export default function ChronicleHome() {
  const [stats, setStats] = useState<Stats | null>(null);
  useEffect(() => {
    chronicleApi.stats().then(setStats).catch(() => setStats(null));
  }, []);
  const owner = isChronicleOwner();

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <Helmet>
        <title>Chronicle — fact-checked history of religion & politics</title>
      </Helmet>
      <div className="flex justify-end p-4">
        <Link to="/chronicle/inbox" className="flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-sm text-muted-foreground hover:text-foreground">
          <Inbox className="h-4 w-4" /> {owner ? "Inbox" : "Archivist"}
        </Link>
      </div>
      <main className="flex flex-1 flex-col items-center px-4 pt-[12vh]">
        <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mb-3">
          <Logo big />
        </motion.div>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="mb-8 max-w-xl text-center text-sm text-muted-foreground">
          Events, people and claims from religion, politics and history — summarised from many sources, fact-checked,
          and cited line by line.
        </motion.p>
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="w-full max-w-2xl">
          <SearchBox autoFocus />
        </motion.div>

        {stats && (
          <p className="mt-6 text-xs text-muted-foreground">
            {stats.events} events · {stats.items} archived items · {stats.claims_checked} claims fact-checked
          </p>
        )}

        {!!stats?.recent_events.length && (
          <div className="mt-10 w-full max-w-3xl">
            <p className="mb-3 text-center text-xs font-semibold uppercase tracking-widest text-muted-foreground">Recently updated</p>
            <div className="flex flex-wrap justify-center gap-2">
              {stats.recent_events.map((e) => (
                <Link key={e.slug} to={`/chronicle/event/${e.slug}`}
                      className="rounded-full border border-border bg-card px-4 py-2 text-sm transition-colors hover:border-primary hover:text-primary">
                  {e.title}
                  {e.date_text && <span className="ml-1.5 text-xs text-muted-foreground">{e.date_text}</span>}
                </Link>
              ))}
            </div>
          </div>
        )}
      </main>
      <Footer />
    </div>
  );
}
