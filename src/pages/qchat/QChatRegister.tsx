/**
 * QuickChat admin — shown inside the admin panel (/admin/qchat).
 *
 * - Protected by the QChat admin password (kept in memory only, never persisted), on top of
 *   the admin panel's own password.
 * - Create chats, register users, set/reset the shared chat password.
 * - Each user can have ONE optional notification email (users can also change it from inside the chat).
 * - "S3 files": usage of the S3 folder qchat/ and a button that deletes every file in it
 *   (deleting messages/chats never removes their files from S3).
 * - The chat password never leaves this browser: it is stretched with PBKDF2
 *   (qchatCrypto.deriveKeys) and only the derived auth token is sent. The other
 *   half of the derived key is the AES-256-GCM key every member uses to
 *   encrypt messages, so the server can never read conversations.
 */
import { readPanelToken } from "@/lib/panelApi";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Bell, Check, Copy, HardDrive, Loader2, Lock, LogOut, Mail, MessageSquare, Pencil, Plus, RefreshCw,
  Bell, Check, Copy, FolderOutput, HardDrive, Loader2, Lock, LogOut, Mail, MessageSquare, Pencil, Plus, RefreshCw,
  ShieldCheck, Trash2, Unlock, UserPlus, X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import ApiClient from "@/lib/api";
import { deriveKeys } from "@/lib/qchatCrypto";
import { TransferDialog, type AdminFetch } from "./QChatTransfer";

const ADMIN_PATH = import.meta.env.VITE_QUICK_CHAT_ADMIN || "qchat/admin/";
const STORAGE_PATH = "qchat-storage/"; // S3 usage / wipe (longer than any chat name, so no clash)
const PIN_RE = /^[0-9]{4}$/; // chat password: exactly 4 digits
const NAME_RE = /^[a-z0-9_-]{1,10}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DEFAULT_NOTIFY_SUBJECT = "Grab your free coupons before they run out";
const DEFAULT_NOTIFY_INTERVAL = 30; // minutes between two notifies by the same user; 0 = no limit
const MAX_NOTIFY_INTERVAL = 7 * 24 * 60;
const intervalError = (v: string) => {
  if (!/^[0-9]+$/.test(v.trim())) return "Notify interval must be a whole number of minutes";
  const n = Number(v);
  return n > MAX_NOTIFY_INTERVAL ? `Notify interval must be between 0 and ${MAX_NOTIFY_INTERVAL} minutes` : null;
};
const IDLE_LOCK_MS = 15 * 60 * 1000;

interface AdminChat {
  name: string;
  notify_subject: string;
  notify_interval: number; // minutes; 0 = no limit
  locked: boolean;
  incorrect_pw_count: number;
  message_count: number;
  users: string[];
  user_emails?: Record<string, string>; // username -> notification email (one per user, optional)
}

type NewUser = { username: string; email?: string };

type ApiResult<T> = { ok: boolean; status: number; data?: T; message?: string };

const chatLink = (chat: string, user: string) =>
  `${window.location.origin}/qchat/${encodeURIComponent(chat)}/${encodeURIComponent(user)}`;

const digitsOnly = (v: string) => v.replace(/\D/g, "").slice(0, 4);

const QChatRegister = () => {

  // ----- Admin session (memory only) -----
  const [adminPw, setAdminPw] = useState<string | null>(null);
  const [pwDraft, setPwDraft] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [chats, setChats] = useState<AdminChat[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [mode, setMode] = useState<"view" | "new" | "storage">("view");
  const [busy, setBusy] = useState(false);

  const api = useCallback(
    async <T,>(method: string, path: string, body?: unknown, pw = adminPw): Promise<ApiResult<T>> => {
      try {
        const resp = await fetch(ApiClient.buildFullUrl(ADMIN_PATH + path), {
          credentials: "include",
          method,
          headers: { "Content-Type": "application/json", token: pw ?? "", "panel-session": readPanelToken() },
          body: body === undefined ? undefined : JSON.stringify(body),
        });
        const json = await resp.json().catch(() => ({}));
        const message = json?.messages?.[0] ?? json?.detail;
        if (resp.status === 403) {
          if (pw !== adminPw) return { ok: false, status: 403, message: "Wrong password" }; // sign-in attempt
          setAdminPw(null); // session no longer valid (admin password changed server-side)
          toast.error("Session expired, sign in again");
        }
        return { ok: resp.status < 300, status: resp.status, data: json?.data, message };
      } catch {
        return { ok: false, status: 0, message: "Network error" };
      }
    },
    [adminPw]
  );

  /** Like api(), but for file downloads / uploads: no JSON, returns the raw response. */
  const adminFetch = useCallback<AdminFetch>(
    (path, init) =>
      fetch(ApiClient.buildFullUrl(ADMIN_PATH + path), {
        ...init,
        credentials: "include",
        cache: "no-store",
        headers: { token: adminPw ?? "", "panel-session": readPanelToken() },
      }),
    [adminPw]
  );

  const logout = useCallback(() => {
    setAdminPw(null);
    setChats([]);
    setSelected(null);
    setMode("view");
  }, []);

  // Auto sign-out after inactivity.
  const idleTimer = useRef<number | null>(null);
  const resetIdle = useRef<(() => void) | null>(null);
  const keepAlive = useCallback(() => resetIdle.current?.(), []);
  useEffect(() => {
    if (!adminPw) return;
    const reset = () => {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => {
        logout();
        toast.info("Signed out after inactivity");
      }, IDLE_LOCK_MS);
    };
    const events = ["mousemove", "keydown", "touchstart", "click"];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    resetIdle.current = reset;
    return () => {
      resetIdle.current = null;
      events.forEach((e) => window.removeEventListener(e, reset));
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
    };
  }, [adminPw, logout]);

  const refresh = useCallback(async () => {
    const r = await api<AdminChat[]>("GET", "");
    if (r.ok && r.data) setChats(r.data);
    else if (r.status !== 403) toast.error(r.message || "Failed to load chats");
  }, [api]);

  const login = async () => {
    const pw = pwDraft;
    if (!pw || loggingIn) return;
    setLoggingIn(true);
    const r = await api<AdminChat[]>("GET", "", undefined, pw);
    setLoggingIn(false);
    if (r.ok && r.data) {
      setAdminPw(pw);
      setPwDraft("");
      setChats(r.data);
    } else {
      toast.error(r.message || "Login failed");
    }
  };

  const replaceChat = (chat?: AdminChat) => {
    if (!chat) return;
    setChats((prev) => {
      const others = prev.filter((c) => c.name !== chat.name);
      return [...others, chat].sort((a, b) => a.name.localeCompare(b.name));
    });
  };

  const current = useMemo(() => chats.find((c) => c.name === selected) ?? null, [chats, selected]);

  // ---------------------------------------------------------------- login screen
  if (!adminPw) {
    return (
      <div className="flex justify-center py-6 sm:py-12">
        <form
          className="w-full max-w-sm p-8 rounded-2xl bg-card border-2 border-border shadow-soft space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            login();
          }}
        >
          <div className="flex flex-col items-center gap-3">
            <div className="w-14 h-14 rounded-full bg-primary/10 flex items-center justify-center">
              <Lock className="w-7 h-7 text-primary" />
            </div>
            <h2 className="text-xl font-semibold">Maintenance is locked</h2>
            <p className="text-sm text-muted-foreground text-center">
              Enter the admin password to manage server.
            </p>
          </div>
          <Input
            type="password"
            autoFocus
            autoComplete="current-password"
            placeholder="Admin password"
            value={pwDraft}
            onChange={(e) => setPwDraft(e.target.value)}
          />
          <Button type="submit" className="w-full" disabled={!pwDraft || loggingIn}>
            {loggingIn ? <Loader2 className="w-4 h-4 animate-spin" /> : "Sign in"}
          </Button>
        </form>
      </div>
    );
  }

  // ---------------------------------------------------------------- main screen
  return (
    <div className="rounded-2xl border-2 border-border bg-card overflow-hidden flex flex-col">
      <header className="border-b border-border bg-muted/30">
        <div className="flex items-center gap-3 px-4 sm:px-5 py-3">
          <div className="flex-1 min-w-0 text-sm text-muted-foreground">
            {chats.length} chat{chats.length === 1 ? "" : "s"} · {chats.reduce((n, c) => n + c.users.length, 0)} users
          </div>
          <Button variant="ghost" size="icon" title="Refresh" onClick={refresh}>
            <RefreshCw className="w-4 h-4" />
          </Button>
          <Button
            variant={mode === "storage" ? "default" : "outline"} size="sm" className="gap-2"
            title="Uploaded files kept in S3"
            onClick={() => {
              setMode("storage");
              setSelected(null);
            }}
          >
            <HardDrive className="w-4 h-4" /> S3 files
          </Button>
          <Button variant="outline" size="sm" className="gap-2" onClick={logout} title="Lock QuickChat again">
            <LogOut className="w-4 h-4" /> Lock
          </Button>
        </div>
      </header>

      <div className="flex-1 flex flex-col md:flex-row min-h-[520px]">
        {/* Chat list */}
        <aside className="w-full md:w-64 border-b md:border-b-0 md:border-r bg-muted/20">
          <div className="p-3">
            <Button
              className="w-full gap-2"
              onClick={() => {
                setMode("new");
                setSelected(null);
              }}
            >
              <Plus className="w-4 h-4" /> New chat
            </Button>
          </div>
          <div className="p-2 space-y-1 max-h-60 md:max-h-[calc(100vh-260px)] overflow-y-auto">
            {chats.map((c) => (
              <button
                key={c.name}
                onClick={() => {
                  setSelected(c.name);
                  setMode("view");
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                  selected === c.name && mode === "view" ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                }`}
              >
                <MessageSquare className="w-4 h-4 shrink-0" />
                <span className="font-medium truncate flex-1">{c.name}</span>
                {c.locked && <Lock className="w-3.5 h-3.5 shrink-0" />}
                <span className="text-xs opacity-70">{c.users.length}</span>
              </button>
            ))}
            {chats.length === 0 && <p className="text-center text-sm text-muted-foreground py-8">No chats yet.</p>}
          </div>
        </aside>

        {/* Detail */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 min-w-0">
          {mode === "storage" ? (
            <StoragePanel api={api} busy={busy} setBusy={setBusy} />
          ) : mode === "new" ? (
            <NewChatForm
              busy={busy}
              existing={chats.map((c) => c.name)}
              onCancel={() => setMode("view")}
              onCreate={async (name, code, users, notify_subject, notify_interval) => {
                setBusy(true);
                try {
                  const { token } = await deriveKeys(code, name);
                  const r = await api<AdminChat>("POST", "", { name, token, users, notify_subject, notify_interval });
                  if (r.ok) {
                    replaceChat(r.data);
                    setSelected(name);
                    setMode("view");
                    toast.success("Chat created");
                  } else toast.error(r.message || "Failed to create chat");
                } catch (e) {
                  toast.error(e instanceof Error ? e.message : "Failed to create chat");
                } finally {
                  setBusy(false);
                }
              }}
            />
          ) : current ? (
            <ChatDetail
              key={current.name}
              chat={current}
              busy={busy}
              setBusy={setBusy}
              api={api}
              adminFetch={adminFetch}
              keepAlive={keepAlive}
              onUpdated={replaceChat}
              onDeleted={() => {
                setChats((prev) => prev.filter((c) => c.name !== current.name));
                setSelected(null);
              }}
            />
          ) : (
            <div className="flex flex-col items-center justify-center h-full min-h-[300px] text-muted-foreground">
              <ShieldCheck className="w-14 h-14 mb-4 opacity-50" />
              <p>Select a chat or create a new one</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ New chat

const PinInput = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <Input
    type="password"
    inputMode="numeric"
    pattern="[0-9]*"
    maxLength={4}
    autoComplete="new-password"
    placeholder="••••"
    className="tracking-[0.5em] text-center text-lg font-mono"
    value={value}
    onChange={(e) => onChange(digitsOnly(e.target.value))}
  />
);

const PasswordFields = ({
  code, setCode, confirm, setConfirm, label = "Chat password (4 digits)",
}: {
  code: string; setCode: (v: string) => void; confirm: string; setConfirm: (v: string) => void; label?: string;
}) => (
  <div className="grid gap-3 grid-cols-2">
    <div className="space-y-2">
      <Label>{label}</Label>
      <PinInput value={code} onChange={setCode} />
    </div>
    <div className="space-y-2">
      <Label>Confirm</Label>
      <PinInput value={confirm} onChange={setConfirm} />
    </div>
  </div>
);

const passwordError = (code: string, confirm: string) => {
  if (!PIN_RE.test(code)) return "Password must be exactly 4 digits";
  if (code !== confirm) return "Passwords don't match";
  return null;
};


const NewChatForm = ({
  busy, existing, onCancel, onCreate,
}: {
  busy: boolean;
  existing: string[];
  onCancel: () => void;
  onCreate: (name: string, code: string, users: NewUser[], notifySubject: string, notifyInterval: number) => void;
}) => {
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState("");
  const [rows, setRows] = useState<{ username: string; email: string }[]>([{ username: "", email: "" }]);
  const [subject, setSubject] = useState("");
  const [interval, setInterval_] = useState(String(DEFAULT_NOTIFY_INTERVAL));

  const setRow = (i: number, patch: Partial<{ username: string; email: string }>) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const submit = () => {
    const n = name.trim().toLowerCase();
    if (!NAME_RE.test(n)) return toast.error("Chat name: 1-10 chars, a-z 0-9 _ -");
    if (existing.includes(n)) return toast.error("A chat with this name already exists");
    const pwErr = passwordError(code, confirm);
    if (pwErr) return toast.error(pwErr);
    const users: NewUser[] = [];
    for (const r of rows) {
      const u = r.username.trim().toLowerCase();
      const e = r.email.trim().toLowerCase();
      if (!u && !e) continue; // empty row
      if (!NAME_RE.test(u)) return toast.error(`Invalid username "${u}" (1-10 chars, a-z 0-9 _ -)`);
      if (users.some((x) => x.username === u)) return toast.error(`"${u}" is listed twice`);
      if (e && !EMAIL_RE.test(e)) return toast.error(`${u}: invalid email "${e}"`);
      users.push(e ? { username: u, email: e } : { username: u });
    }
    if (users.length === 0) return toast.error("Register at least one user");
    const ivErr = intervalError(interval);
    if (ivErr) return toast.error(ivErr);
    onCreate(n, code, users, subject.trim(), Number(interval));
  };

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <h2 className="text-xl font-semibold">Create chat</h2>
      <div className="space-y-2">
        <Label>Chat name</Label>
        <Input placeholder="e.g. family" value={name} maxLength={10} onChange={(e) => setName(e.target.value.toLowerCase())} />
      </div>
      <PasswordFields code={code} setCode={setCode} confirm={confirm} setConfirm={setConfirm} />
      <p className="text-xs text-muted-foreground -mt-2">
        4 digits, shared by every user in this chat. It encrypts all messages in the browser and is never sent to
        the server. Share it with members yourself — it can't be recovered.
      </p>
      <div className="space-y-2">
        <Label>Users</Label>
        <p className="text-xs text-muted-foreground">
          Only these users can open the chat. Email is optional (one per user) and gets the bell notifications.
        </p>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex gap-2">
              <Input
                className="w-32 shrink-0"
                placeholder="username"
                maxLength={10}
                value={r.username}
                onChange={(e) => setRow(i, { username: e.target.value.toLowerCase() })}
              />
              <Input
                type="email"
                placeholder="email (optional)"
                value={r.email}
                onChange={(e) => setRow(i, { email: e.target.value })}
              />
              <Button
                type="button" variant="ghost" size="icon" title="Remove row"
                disabled={rows.length === 1}
                onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          ))}
        </div>
        <Button
          type="button" variant="outline" size="sm" className="gap-2"
          onClick={() => setRows((prev) => [...prev, { username: "", email: "" }])}
        >
          <Plus className="w-4 h-4" /> Add user
        </Button>
      </div>
      <div className="space-y-2">
        <Label>Notify email subject (optional)</Label>
        <Input placeholder={DEFAULT_NOTIFY_SUBJECT} maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label>Notify interval (minutes)</Label>
        <Input
          type="number" inputMode="numeric" min={0} max={MAX_NOTIFY_INTERVAL} className="w-32"
          value={interval} onChange={(e) => setInterval_(e.target.value)}
        />
        <p className="text-xs text-muted-foreground">
          How long a user must wait before pressing the bell again. 0 = no limit.
        </p>
      </div>
      <div className="flex gap-3 pt-2">
        <Button className="flex-1" onClick={submit} disabled={busy}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Create chat"}
        </Button>
        <Button variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
      </div>
    </div>
  );
};

// ------------------------------------------------------------------ Chat detail

type Api = <T>(method: string, path: string, body?: unknown) => Promise<ApiResult<T>>;

const ChatDetail = ({
  chat, busy, setBusy, api, adminFetch, keepAlive, onUpdated, onDeleted,
}: {
  chat: AdminChat;
  busy: boolean;
  setBusy: (b: boolean) => void;
  api: Api;
  adminFetch: AdminFetch;
  keepAlive: () => void;
  onUpdated: (c?: AdminChat) => void;
  onDeleted: () => void;
}) => {
  const [transferring, setTransferring] = useState(false);
  const [newUser, setNewUser] = useState("");
  const [newUserEmail, setNewUserEmail] = useState("");
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState("");
  const [editing, setEditing] = useState<string | null>(null); // username whose email is being edited
  const [emailDraft, setEmailDraft] = useState("");
  const [subject, setSubject] = useState(chat.notify_subject);
  const [interval, setInterval_] = useState(String(chat.notify_interval ?? DEFAULT_NOTIFY_INTERVAL));
  const base = encodeURIComponent(chat.name) + "/";

  const run = async <T,>(fn: () => Promise<ApiResult<T>>, success: string) => {
    setBusy(true);
    try {
      const r = await fn();
      if (r.ok) {
        onUpdated(r.data as AdminChat | undefined);
        toast.success(success);
      } else toast.error(r.message || "Request failed");
      return r.ok;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Request failed");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addUser = async () => {
    const u = newUser.trim().toLowerCase();
    if (!NAME_RE.test(u)) return toast.error("Username: 1-10 chars, a-z 0-9 _ -");
    const e = newUserEmail.trim().toLowerCase();
    if (e && !EMAIL_RE.test(e)) return toast.error("Enter a valid email (or leave it empty)");
    if (await run(() => api("POST", base + "users/", { username: u, ...(e ? { email: e } : {}) }), `Registered ${u}`)) {
      setNewUser("");
      setNewUserEmail("");
    }
  };

  const removeUser = (u: string) => {
    if (!window.confirm(`Remove ${u} from ${chat.name}?`)) return;
    run(() => api("DELETE", base + "users/" + encodeURIComponent(u) + "/"), `Removed ${u}`);
  };

  const changePassword = async () => {
    const err = passwordError(code, confirm);
    if (err) return toast.error(err);
    if (!window.confirm(
      `Change the password for "${chat.name}"?\n\nAll ${chat.message_count} existing messages will be deleted ` +
      `(they were encrypted with the old password) and everyone will be signed out.`
    )) return;
    setBusy(true);
    let token: string;
    try {
      token = (await deriveKeys(code, chat.name)).token;
    } catch (e) {
      setBusy(false);
      return toast.error(e instanceof Error ? e.message : "Key derivation failed");
    }
    if (await run(() => api("PUT", "", { name: chat.name, token }), "Password changed")) {
      setCode("");
      setConfirm("");
    }
  };

  // One optional email per user. "" removes it.
  const saveUserEmail = async (u: string, value: string) => {
    const e = value.trim().toLowerCase();
    if (e && !EMAIL_RE.test(e)) return toast.error("Enter a valid email");
    if (!e && !window.confirm(`Remove ${u}'s notification email?`)) return;
    const path = base + "users/" + encodeURIComponent(u) + "/";
    if (await run(() => api("PUT", path, { email: e }), e ? `Email saved for ${u}` : `Email removed for ${u}`)) {
      setEditing(null);
    }
  };

  const startEdit = (u: string) => {
    setEditing(u);
    setEmailDraft(chat.user_emails?.[u] ?? "");
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Link copied");
    } catch {
      toast.error("Copy failed");
    }
  };

  return (
    <div className="max-w-2xl mx-auto space-y-8">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-2xl font-semibold">{chat.name}</h2>
        <Badge variant="secondary">{chat.message_count} messages</Badge>
        {chat.locked ? (
          <Badge variant="destructive">Locked</Badge>
        ) : chat.incorrect_pw_count > 0 ? (
          <Badge variant="outline">{chat.incorrect_pw_count} failed logins</Badge>
        ) : null}
        <div className="flex-1" />
        {chat.locked && (
          <Button
            variant="outline" size="sm" className="gap-2" disabled={busy}
            onClick={() => run(() => api("PUT", "", { name: chat.name, unlock: true }), "Unlocked")}
          >
            <Unlock className="w-4 h-4" /> Unlock
          </Button>
        )}
        <Button
          variant="outline" size="sm" className="gap-2" disabled={busy}
          title="Save decrypted copies of this chat's files to a separate S3 folder"
          onClick={() => setTransferring(true)}
        >
          <FolderOutput className="w-4 h-4" /> Transfer
        </Button>
      </div>

      {transferring && (
        <TransferDialog
          chat={chat.name} adminFetch={adminFetch} keepAlive={keepAlive} onClose={() => setTransferring(false)}
        />
      )}

      {/* Users */}
      <section className="space-y-3">
        <h3 className="font-semibold">Users</h3>
        {chat.users.length === 0 ? (
          <p className="text-sm text-amber-600 dark:text-amber-400">
            No users registered — nobody can open this chat until you add one.
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">Only these users can open this chat, each with their own link.</p>
        )}
        <ul className="divide-y rounded-lg border">
          {chat.users.map((u) => {
            const email = chat.user_emails?.[u];
            return (
              <li key={u} className="px-3 py-2 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-medium w-24 truncate">{u}</span>
                  <code className="flex-1 min-w-0 truncate text-xs text-muted-foreground">{chatLink(chat.name, u)}</code>
                  <Button variant="ghost" size="icon" title="Copy link" onClick={() => copy(chatLink(chat.name, u))}>
                    <Copy className="w-4 h-4" />
                  </Button>
                  <Button variant="ghost" size="icon" title="Remove user" disabled={busy} onClick={() => removeUser(u)}>
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                {editing === u ? (
                  <form
                    className="flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      saveUserEmail(u, emailDraft);
                    }}
                  >
                    <Input
                      type="email"
                      autoFocus
                      placeholder="name@example.com"
                      value={emailDraft}
                      onChange={(e) => setEmailDraft(e.target.value)}
                      onKeyDown={(e) => e.key === "Escape" && setEditing(null)}
                    />
                    <Button type="submit" size="icon" title="Save" disabled={busy || !emailDraft.trim()}>
                      <Check className="w-4 h-4" />
                    </Button>
                    <Button type="button" variant="ghost" size="icon" title="Cancel" onClick={() => setEditing(null)}>
                      <X className="w-4 h-4" />
                    </Button>
                  </form>
                ) : (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span className="flex-1 min-w-0 truncate">{email || "No notification email"}</span>
                    <Button
                      variant="ghost" size="sm" className="h-7 gap-1 text-xs" disabled={busy}
                      onClick={() => startEdit(u)}
                    >
                      <Pencil className="w-3 h-3" /> {email ? "Change" : "Add email"}
                    </Button>
                    {email && (
                      <Button
                        variant="ghost" size="sm" className="h-7 text-xs text-destructive hover:text-destructive"
                        disabled={busy} onClick={() => saveUserEmail(u, "")}
                      >
                        Remove
                      </Button>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            addUser();
          }}
        >
          <Input
            className="w-32 shrink-0" placeholder="username" maxLength={10} value={newUser}
            onChange={(e) => setNewUser(e.target.value.toLowerCase())}
          />
          <Input
            type="email" placeholder="email (optional)" value={newUserEmail}
            onChange={(e) => setNewUserEmail(e.target.value)}
          />
          <Button type="submit" className="gap-2" disabled={busy || !newUser.trim()}>
            <UserPlus className="w-4 h-4" /> Add
          </Button>
        </form>
      </section>

      {/* Password */}
      <section className="space-y-3">
        <h3 className="font-semibold">Change chat password</h3>
        <PasswordFields code={code} setCode={setCode} confirm={confirm} setConfirm={setConfirm} label="New password" />
        <p className="text-xs text-muted-foreground">Deletes all existing messages and signs everyone out.</p>
        <Button variant="secondary" disabled={busy || code.length !== 4 || confirm.length !== 4} onClick={changePassword}>
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : "Change password"}
        </Button>
      </section>

      {/* Notify subject */}
      <section className="space-y-3">
        <h3 className="font-semibold">Notify email subject</h3>
        <p className="text-xs text-muted-foreground">
          Subject of the email sent to the other users' emails when someone presses{" "}
          <Bell className="inline w-3 h-3" /> in the chat. The email body is the fixed HTML template on the server.
        </p>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => api("PUT", "", { name: chat.name, notify_subject: subject.trim() }), "Subject saved");
          }}
        >
          <Input placeholder={DEFAULT_NOTIFY_SUBJECT} maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} />
          <Button type="submit" variant="secondary" disabled={busy || subject.trim() === chat.notify_subject}>
            Save
          </Button>
        </form>
      </section>

      {/* Notify interval */}
      <section className="space-y-3">
        <h3 className="font-semibold">Notify interval</h3>
        <p className="text-xs text-muted-foreground">
          Minutes each user must wait between two <Bell className="inline w-3 h-3" /> notifications in this chat.
          0 = they can notify as often as they like.
        </p>
        <form
          className="flex gap-2 items-center"
          onSubmit={(e) => {
            e.preventDefault();
            const err = intervalError(interval);
            if (err) return toast.error(err);
            run(() => api("PUT", "", { name: chat.name, notify_interval: Number(interval) }), "Notify interval saved");
          }}
        >
          <Input
            type="number" inputMode="numeric" min={0} max={MAX_NOTIFY_INTERVAL} className="w-32"
            value={interval} onChange={(e) => setInterval_(e.target.value)}
          />
          <span className="text-sm text-muted-foreground">min</span>
          <Button type="submit" variant="secondary" disabled={busy || interval.trim() === String(chat.notify_interval)}>
            Save
          </Button>
        </form>
      </section>

      {/* Danger zone */}
      <section className="pt-4 border-t">
        <Button
          variant="destructive" className="gap-2" disabled={busy}
          onClick={async () => {
            if (!window.confirm(
              `Delete chat "${chat.name}", all its users and messages? This can't be undone.\n\n` +
              "Uploaded files stay in S3 (remove them with \"S3 files\" at the top)."
            )) return;
            setBusy(true);
            const r = await api("DELETE", base);
            setBusy(false);
            if (r.ok) {
              onDeleted();
              toast.success("Chat deleted");
            } else toast.error(r.message || "Delete failed");
          }}
        >
          <Trash2 className="w-4 h-4" /> Delete chat
        </Button>
      </section>
    </div>
  );
};

// ------------------------------------------------------------------ S3 files

interface StorageSummary {
  bucket: string;
  prefix: string;
  files: number;
  bytes: number;
  chats: Record<string, { files: number; bytes: number }>;
}

const formatBytes = (n: number) => {
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
};

const StoragePanel = ({
  api, busy, setBusy,
}: {
  api: <T,>(method: string, path: string, body?: unknown) => Promise<ApiResult<T>>;
  busy: boolean;
  setBusy: (b: boolean) => void;
}) => {
  const [summary, setSummary] = useState<StorageSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await api<StorageSummary>("GET", STORAGE_PATH);
    setLoading(false);
    if (r.ok && r.data) {
      setSummary(r.data);
      setError(null);
    } else setError(r.message || "Failed to load S3 usage");
  }, [api]);

  useEffect(() => {
    load();
  }, [load]);

  const wipe = async () => {
    if (!summary) return;
    const typed = window.prompt(
      `Delete ALL ${summary.files} QuickChat file(s) (${formatBytes(summary.bytes)}) from S3 ` +
      `"${summary.bucket}/${summary.prefix}"?\n\nMessages stay, but their attachments will no longer open. ` +
      "This can't be undone.\n\nType DELETE to confirm."
    );
    if (typed !== "DELETE") return;
    setBusy(true);
    const r = await api<{ deleted: number }>("DELETE", STORAGE_PATH);
    setBusy(false);
    if (r.ok) toast.success(r.message || "Deleted");
    else toast.error(r.message || "Delete failed");
    load();
  };

  const chats = summary ? Object.entries(summary.chats).sort(([a], [b]) => a.localeCompare(b)) : [];

  return (
    <div className="max-w-2xl space-y-6">
      <div className="flex items-center gap-3">
        <h2 className="text-2xl font-semibold flex-1">QuickChat files in S3</h2>
        <Button variant="ghost" size="icon" title="Refresh" onClick={load} disabled={loading}>
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">
        Every upload (including one-time files) is kept at <code>qchat/&lt;chat&gt;/&lt;user&gt;/</code>.
        Deleting messages or chats only removes them from the database; the files stay here until you delete them below.
      </p>

      {loading && !summary ? (
        <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
      ) : error ? (
        <p className="text-sm text-destructive">{error}</p>
      ) : summary ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground">Files</div>
              <div className="text-2xl font-semibold">{summary.files}</div>
            </div>
            <div className="rounded-xl border p-4">
              <div className="text-xs text-muted-foreground">Total size</div>
              <div className="text-2xl font-semibold">{formatBytes(summary.bytes)}</div>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            Bucket <code>{summary.bucket}</code> · folder <code>{summary.prefix}</code>
          </p>

          {chats.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-muted-foreground border-b">
                  <th className="py-2 font-medium">Chat folder</th>
                  <th className="py-2 font-medium text-right">Files</th>
                  <th className="py-2 font-medium text-right">Size</th>
                </tr>
              </thead>
              <tbody>
                {chats.map(([name, c]) => (
                  <tr key={name} className="border-b last:border-0">
                    <td className="py-2 font-mono">{name}</td>
                    <td className="py-2 text-right">{c.files}</td>
                    <td className="py-2 text-right">{formatBytes(c.bytes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <section className="pt-4 border-t">
            <Button variant="destructive" className="gap-2" disabled={busy || summary.files === 0} onClick={wipe}>
              <Trash2 className="w-4 h-4" /> Delete all QuickChat files from S3
            </Button>
          </section>
        </>
      ) : null}
    </div>
  );
};

export default QChatRegister;
