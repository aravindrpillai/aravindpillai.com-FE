/**
 * The shared sign-in panel (Google) used by Stocks, Fact Check and Exam Prep. Shown by an app when it has no
 * working session. It looks at the saved session (lib/accessApi) and shows one of:
 *
 *   - "Continue with Google"            no session
 *   - "Your account doesn't include …"  signed in, but the admin took this app away
 *   - "You've used today's N minutes"   daily limit reached (resets at midnight server time)
 *   - "Continue as <email>"             a session that should work: hands it to the app (onReady)
 *
 * Styling uses the theme tokens only, so it sits inside each app's own card (usually components/AccessLayout,
 * which also shows the 30-minutes-a-day note).
 */
import { useCallback, useEffect, useState } from "react";
import { Hourglass, Loader2, LogOut } from "lucide-react";
import {
  hasApp, minutesText, refreshAccess, resetsText, signOutEverywhere, startGoogleSignIn, usageFor,
  type AccessAppId, type AccessSession,
} from "@/lib/accessApi";
import { cn } from "@/lib/utils";

interface Props {
  app: AccessAppId;
  appLabel: string;
  onReady: (session: AccessSession) => void;
  className?: string;
}

export function GoogleLogo({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

type View = "loading" | "signed-out" | "no-app" | "limit" | "ready";

export default function AccessSignIn({ app, appLabel, onReady, className }: Props) {
  const [session, setSession] = useState<AccessSession | null>(null);
  const [view, setView] = useState<View>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setView("loading");
    const s = await refreshAccess();
    setSession(s);
    if (!s) setView("signed-out");
    else if (!hasApp(app, s)) setView("no-app");
    else if (usageFor(app, s.user).limit_reached) setView("limit");
    else setView("ready");
  }, [app]);

  useEffect(() => {
    load();
  }, [load]);

  const google = async () => {
    setBusy(true);
    setError("");
    try {
      await startGoogleSignIn();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start Google sign-in");
      setBusy(false);
    }
  };

  const signOut = () => {
    signOutEverywhere();
    setSession(null);
    setView("signed-out");
  };

  const googleButton = (label = "Continue with Google") => (
    <button
      type="button"
      onClick={google}
      disabled={busy}
      className="flex h-11 w-full items-center justify-center gap-3 rounded-lg border border-input bg-background text-sm font-medium text-foreground shadow-sm transition hover:bg-muted disabled:opacity-60"
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <GoogleLogo />}
      {label}
    </button>
  );

  const usage = session ? usageFor(app, session.user) : undefined;
  return (
    <div className={cn("space-y-4", className)}>
      {view === "loading" && (
        <div className="flex justify-center py-6">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      )}

      {view === "signed-out" && (
        <>
          {googleButton()}
          <p className="text-center text-xs leading-relaxed text-muted-foreground">
            Any Google account works. No password to create.
          </p>
        </>
      )}

      {view === "no-app" && session && (
        <>
          <p className="rounded-lg bg-muted px-3 py-2.5 text-center text-sm">
            <span className="font-medium break-all">{session.user.email}</span> doesn't have access to {appLabel} (or it
            has expired). Talk to the admin to get access.
          </p>
          {googleButton("Use another Google account")}
        </>
      )}

      {view === "limit" && session && usage && (
        <div className="rounded-lg border border-border bg-muted/50 p-4 text-center">
          <Hourglass className="mx-auto mb-2 h-5 w-5 text-muted-foreground" />
          <p className="text-sm font-medium">You've used today's {minutesText(usage.limit_minutes ?? 0)}</p>
          <p className="mt-1 text-xs text-muted-foreground">Come back after {resetsText(usage.resets_at)}.</p>
          <p className="mt-1 text-xs text-muted-foreground">Need more time today? Talk to the admin.</p>
          <button onClick={load} className="mt-3 text-xs font-medium text-primary hover:underline">Check again</button>
        </div>
      )}

      {view === "ready" && session && usage && (
        <>
          <button
            type="button"
            onClick={() => onReady(session)}
            className="flex h-11 w-full min-w-0 items-center justify-center gap-2 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground transition hover:opacity-90"
          >
            <span className="truncate">Continue as {session.user.email}</span>
          </button>
          <p className="text-center text-xs text-muted-foreground">
            {usage.remaining_minutes === null ? "No daily limit." : `${minutesText(usage.remaining_minutes)} left today.`}
          </p>
        </>
      )}

      {session && view !== "loading" && view !== "signed-out" && (
        <button onClick={signOut} className="mx-auto flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground">
          <LogOut className="h-3.5 w-3.5" /> Sign out
        </button>
      )}

      {error && <p className="text-center text-sm text-destructive">{error}</p>}
    </div>
  );
}
