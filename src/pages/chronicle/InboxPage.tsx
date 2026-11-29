import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Helmet } from "react-helmet";
import { Globe, Link2, Loader2, LogOut, Scale, ShieldCheck, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { chronicleApi, chronicleOwnerToken } from "@/lib/chronicleApi";
import AccessSignIn from "@/components/AccessSignIn";
import AccessLayout, { type AccessFeature } from "@/components/AccessLayout";
import SiteFrame from "@/components/SiteFrame";
import { signOutEverywhere } from "@/lib/accessApi";
import { PanelHttpError, panelApi, readPanelToken, storePanelToken } from "@/lib/panelApi";
import Shell from "./components/Shell";
import ItemsList from "./inbox/ItemsList";
import ReviewPanel from "./inbox/ReviewPanel";
import StatusPanel from "./inbox/StatusPanel";
import UploadPanel from "./inbox/UploadPanel";

/** Sign-in: Google (Fact Check access, daily minutes) — or the admin panel password (same session as /admin). */
function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const [admin, setAdmin] = useState(false);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await panelApi.login(pw);
      storePanelToken(token);
      onLogin(token);
    } catch (err) {
      setError(err instanceof PanelHttpError ? err.message : "Login failed");
    } finally {
      setBusy(false);
    }
  };
  return (
    <AccessLayout
      icon={ShieldCheck}
      name="Fact Check"
      eyebrow="Chronicle archive"
      headline="Sourced, neutral dossiers on contested events."
      description="Fact Check turns documents and web research into dossiers where every claim links back to its source. A second AI provider then audits each dossier for neutrality before it is published to the archive."
      features={FACTCHECK_FEATURES}
      cardTitle={admin ? "Admin sign-in" : "Archivist sign-in"}
      cardSubtitle={admin ? "Use the admin panel password." : "Upload, research and review need Fact Check access."}
      showPolicy={!admin}
    >
      {!admin ? (
        <>
          <AccessSignIn app="factcheck" appLabel="Fact Check" onReady={(s) => onLogin(s.token)} />
          <button onClick={() => setAdmin(true)} className="mx-auto mt-4 block text-xs text-muted-foreground hover:text-foreground">
            Site owner? Use the admin password
          </button>
        </>
      ) : (
        <form onSubmit={submit}>
          <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus placeholder="Password" />
          {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy || !pw} className="mt-4 w-full">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Sign in"}
          </Button>
          <button type="button" onClick={() => setAdmin(false)} className="mx-auto mt-4 block text-xs text-muted-foreground hover:text-foreground">
            Back to Google sign-in
          </button>
        </form>
      )}
    </AccessLayout>
  );
}

const FACTCHECK_FEATURES: AccessFeature[] = [
  { icon: Upload, title: "Upload or research", text: "Add documents yourself, or give a topic and let it search Wikipedia, court and government records, news and fact-checkers." },
  { icon: Link2, title: "Every claim sourced", text: "Dossiers cite where each fact came from, so readers can check it." },
  { icon: Scale, title: "Audited for neutrality", text: "A different AI provider reviews each dossier for bias before you approve it." },
];

function ResearchBox() {
  const navigate = useNavigate();
  const [topic, setTopic] = useState("");
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    try {
      const ev = await chronicleApi.research(topic);
      toast.success(ev.kind === "item" ? "Link added — reading it now" : "Research started");
      navigate(ev.kind === "item" ? `/chronicle/item/${ev.id}` : `/chronicle/event/${ev.slug}`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="rounded-2xl border border-border bg-card p-5">
      <h3 className="mb-1 flex items-center gap-2 font-semibold"><Globe className="h-4 w-4 text-primary" /> Research a topic from the web</h3>
      <p className="mb-3 text-sm text-muted-foreground">
        No upload needed: the topic is searched (Wikipedia, court and government records, news, fact-checkers), a sourced
        dossier is written, then audited for neutrality by a different AI provider.
      </p>
      <form onSubmit={(e) => { e.preventDefault(); if (topic.trim().length >= 3) go(); }} className="flex gap-2">
        <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Demolition of the Babri Masjid" />
        <Button type="submit" disabled={busy || topic.trim().length < 3}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Research"}</Button>
      </form>
    </div>
  );
}

export default function InboxPage() {
  const [token, setToken] = useState("");
  const [checked, setChecked] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const panel = readPanelToken();
    if (panel) {
      panelApi.session(panel)
        .then(() => setToken(panel))
        .catch(() => { storePanelToken(""); setToken(chronicleOwnerToken()); })
        .finally(() => setChecked(true));
      return;
    }
    setToken(chronicleOwnerToken()); // the shared Google session, when it lists Fact Check
    setChecked(true);
  }, []);

  const logout = useCallback(() => {
    storePanelToken("");
    signOutEverywhere();
    setToken("");
  }, []);
  const authError = useCallback(() => {
    // Ended, Fact Check taken away, or today's minutes used up: the sign-in panel says which.
    toast.error("Session ended — sign in again");
    storePanelToken("");
    setToken("");
  }, []);

  if (checked && !token) {
    return (
      <SiteFrame>
        <Helmet><title>Sign in — Fact Check</title></Helmet>
        <Login onLogin={setToken} />
      </SiteFrame>
    );
  }

  return (
    <Shell>
      <Helmet><title>Inbox — Chronicle</title></Helmet>
      {!checked ? null : (
        <div className="space-y-6">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-3xl font-bold">Inbox</h1>
            <Button variant="ghost" size="sm" onClick={logout} className="gap-1.5"><LogOut className="h-4 w-4" /> Sign out</Button>
          </div>
          <Tabs defaultValue="inbox">
            <TabsList>
              <TabsTrigger value="inbox">Add & track</TabsTrigger>
              <TabsTrigger value="review">Review</TabsTrigger>
              <TabsTrigger value="status">Status & cost</TabsTrigger>
            </TabsList>
            <TabsContent value="inbox" className="space-y-6">
              <UploadPanel onUploaded={() => setRefreshKey((k) => k + 1)} onAuthError={authError} />
              <ResearchBox />
              <ItemsList refreshKey={refreshKey} onAuthError={authError} />
            </TabsContent>
            <TabsContent value="review"><ReviewPanel /></TabsContent>
            <TabsContent value="status"><StatusPanel /></TabsContent>
          </Tabs>
        </div>
      )}
    </Shell>
  );
}
