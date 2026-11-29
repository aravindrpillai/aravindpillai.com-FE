/**
 * /auth/google/callback — where Google sends the browser back after sign-in (must be listed under the OAuth client's
 * "Authorized redirect URIs" for every site domain). Exchanges the code for the shared session (lib/accessApi) and
 * returns to the page that started the sign-in.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { completeGoogleSignIn } from "@/lib/accessApi";

export default function GoogleCallbackPage() {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const started = useRef(false); // the code is single-use: never exchange it twice (StrictMode double effects)

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    document.title = "Signing in…";
    completeGoogleSignIn(new URLSearchParams(window.location.search))
      .then((to) => navigate(to, { replace: true }))
      .catch((e: Error) => setError(e.message || "Sign-in failed"));
  }, [navigate]);

  return (
    <main className="flex min-h-[100dvh] items-center justify-center bg-background px-4">
      {error ? (
        <div className="max-w-sm text-center">
          <p className="text-sm text-destructive">{error}</p>
          <Link to="/" className="mt-3 inline-block text-sm font-medium text-primary hover:underline">Back to home</Link>
        </div>
      ) : (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Signing you in…
        </div>
      )}
    </main>
  );
}
