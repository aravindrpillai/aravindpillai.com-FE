import { useState } from "react";
import { Check, Loader2, Mail } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { stocksApi, type Market, type PremarketOverview, type StocksConfig } from "@/lib/stocksApi";
import { MARKET_META } from "./format";
import { cx } from "./ui";

const MARKETS: Market[] = ["US", "CA", "IN"];
// Exchange time zones, so the scan time reads the way the market quotes it (8:30 AM EST, 8:15 AM IST).
const MARKET_TZ: Record<Market, string> = { US: "America/New_York", CA: "America/Toronto", IN: "Asia/Kolkata" };

function nextScan(pm: PremarketOverview | undefined, m: Market) {
  const due = pm?.markets.find((x) => x.market === m)?.due_at;
  if (!due) return "";
  return new Date(due).toLocaleString(undefined, {
    weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: MARKET_TZ[m], timeZoneName: "short",
  });
}

const leadText = (min: number) => (min % 60 === 0 ? `${min / 60} hour${min === 60 ? "" : "s"}` : `${min} minutes`);

/** Header button: the signed-in user picks which markets' pre-market picks are emailed to them. */
export default function EmailAlerts({ token, config }: { token: string; config: StocksConfig }) {
  const email = config.session?.email ?? "";
  const pm = config.premarket;
  const [markets, setMarkets] = useState<Market[]>(config.session?.email_markets ?? []);
  const [saving, setSaving] = useState<Market | null>(null);
  const [error, setError] = useState("");

  const toggle = async (m: Market) => {
    const next = markets.includes(m) ? markets.filter((x) => x !== m) : [...markets, m];
    setSaving(m);
    setError("");
    try {
      setMarkets((await stocksApi.setSubscription(token, next)).email_markets);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(null);
    }
  };

  if (pm && !pm.enabled) return null;
  const on = markets.length > 0;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button title="Pre-market email" aria-label="Pre-market email"
          className={cx("relative flex h-9 w-9 items-center justify-center rounded-lg hover:bg-muted",
            on ? "text-primary" : "text-muted-foreground hover:text-foreground")}>
          <Mail className="h-4 w-4" />
          {on && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-primary" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 border-border bg-card p-4 text-foreground">
        <div className="text-sm font-semibold">Pre-market picks by email</div>
        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
          On every trading day a scan runs {leadText(pm?.lead_minutes ?? 60)} before the market opens, and its buy picks are emailed to {email ? <span className="font-medium text-foreground">{email}</span> : "you"}.
        </p>
        {!email ? (
          <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-xs">
            Your username is not an email address, so emails can't be sent. Ask the site owner to change it to your email.
          </p>
        ) : (
          <div className="mt-3 space-y-1.5">
            {MARKETS.map((m) => {
              const checked = markets.includes(m);
              return (
                <button key={m} type="button" onClick={() => toggle(m)} disabled={saving !== null} aria-pressed={checked}
                  className={cx("flex w-full items-center gap-3 rounded-lg border px-3 py-2 text-left transition disabled:opacity-60",
                    checked ? "border-primary bg-primary/5" : "border-border hover:bg-muted")}>
                  <span aria-hidden className="text-base">{MARKET_META[m].flag}</span>
                  <span className="flex-1 leading-tight">
                    <span className="block text-sm font-medium">{MARKET_META[m].label}</span>
                    <span className="block text-[11px] text-muted-foreground">{nextScan(pm, m) ? `Next: ${nextScan(pm, m)}` : ""}</span>
                  </span>
                  <span className={cx("flex h-5 w-5 items-center justify-center rounded border",
                    checked ? "border-primary bg-primary text-primary-foreground" : "border-input")}>
                    {saving === m ? <Loader2 className="h-3 w-3 animate-spin" /> : checked && <Check className="h-3 w-3" />}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
        <p className="mt-3 text-[11px] text-muted-foreground">Automated research ideas, not financial advice.</p>
      </PopoverContent>
    </Popover>
  );
}
