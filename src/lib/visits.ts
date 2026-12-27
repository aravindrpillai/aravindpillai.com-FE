/**
 * Visitor log client: reports each page opened to the backend (arp/visits/), shown in admin panel -> Tracking.
 *
 * The visitor id is an HttpOnly cookie set by the server. A copy in localStorage restores it if only the
 * cookies are cleared. The fingerprint is just a hint for the admin that two visitors may be one device.
 */
import { readPanelToken } from "./panelApi";

const BASE: string = import.meta.env.VITE_API_BASE_URL;
const BACKUP_KEY = "visitor_id";

/** Notepad codes are encryption secrets: they must never leave the browser. */
export function maskPath(pathname: string): string {
  return pathname.replace(/^\/+textbox\/+[^/].*$/i, "/textbox/***");
}

function gpu(): string {
  try {
    const gl = document.createElement("canvas").getContext("webgl");
    if (!gl) return "";
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return name;
  } catch {
    return "";
  }
}

function drawCanvas(): string {
  const c = document.createElement("canvas");
  c.width = 240;
  c.height = 60;
  const g = c.getContext("2d");
  if (!g) return "";
  g.textBaseline = "top";
  g.font = "16px Arial";
  g.fillStyle = "#f60";
  g.fillRect(100, 5, 80, 30);
  g.fillStyle = "#069";
  g.fillText("Visitor \u{1F600} gjpqy 123", 4, 12);
  g.strokeStyle = "rgba(20,160,90,.6)";
  g.arc(60, 30, 22, 0, Math.PI * 2);
  g.stroke();
  return c.toDataURL();
}

const FONTS = [
  "Arial Black", "Bahnschrift", "Calibri", "Cambria", "Candara", "Comic Sans MS", "Consolas", "Futura", "Gill Sans",
  "Helvetica Neue", "Impact", "Menlo", "Noto Sans", "Optima", "Roboto", "Segoe UI", "SF Pro Text", "Tahoma", "Ubuntu",
];

function fonts(): string {
  const g = document.createElement("canvas").getContext("2d");
  if (!g) return "";
  const width = (family: string) => {
    g.font = `40px ${family}`;
    return g.measureText("mmmmwwlli10O&").width;
  };
  const mono = width("monospace");
  const serif = width("serif");
  return FONTS.filter((f) => width(`"${f}", monospace`) !== mono || width(`"${f}", serif`) !== serif).join(",");
}

interface UAData {
  getHighEntropyValues?: (hints: string[]) => Promise<{
    model?: string; platformVersion?: string; architecture?: string; bitness?: string; formFactors?: string[];
    fullVersionList?: { brand: string; version: string }[];
  }>;
}
type Nav = Navigator & {
  deviceMemory?: number;
  connection?: { effectiveType?: string; downlink?: number; rtt?: number };
  userAgentData?: UAData;
};

/** Model, exact OS and browser versions. Only Chrome-based browsers answer; Safari and Firefox do not have this. */
async function deviceHints() {
  try {
    const h = await (navigator as Nav).userAgentData?.getHighEntropyValues?.([
      "model", "platformVersion", "architecture", "bitness", "formFactors", "fullVersionList",
    ]);
    if (!h) return {};
    const brands = (h.fullVersionList || []).filter((b) => !/not.?a.?brand/i.test(b.brand));
    const browser = brands.find((b) => b.brand !== "Chromium") || brands[0];
    return {
      model: h.model,
      platform_version: h.platformVersion,
      architecture: [h.architecture, h.bitness && `${h.bitness}-bit`].filter(Boolean).join(" "),
      form_factor: (h.formFactors || []).join(", "),
      browser_version: browser?.version,
    };
  } catch {
    return {};
  }
}

function clientInfo() {
  const n = navigator as Nav;
  return {
    screen: `${screen.width}x${screen.height}`,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    pixel_ratio: window.devicePixelRatio,
    color_depth: screen.colorDepth,
    language: n.language,
    languages: (n.languages || []).join(", "),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    platform: n.platform,
    cores: n.hardwareConcurrency,
    memory: n.deviceMemory,
    touch: n.maxTouchPoints,
    gpu: gpu(),
    connection: n.connection?.effectiveType,
    speed: n.connection?.downlink ? `${n.connection.downlink} Mbps, ${n.connection.rtt ?? "?"} ms` : "",
    color_scheme: window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    orientation: screen.orientation?.type,
    opened_as: window.matchMedia?.("(display-mode: standalone)").matches ? "installed app" : "browser tab",
  };
}

async function fingerprint(info: ReturnType<typeof clientInfo>): Promise<string> {
  try {
    // Privacy browsers add random noise to canvases; a result that changes would never match again.
    const first = drawCanvas();
    const canvas = first === drawCanvas() ? first : "";
    const size = [screen.width, screen.height].sort((a, b) => a - b).join("x"); // same in both orientations
    const parts = [size, info.color_depth, info.timezone, info.platform, info.cores, info.memory, info.touch, info.gpu, fonts(), canvas];
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("|")));
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return "";
  }
}

function backup(id?: string): string | undefined {
  try {
    if (id) localStorage.setItem(BACKUP_KEY, id);
    return localStorage.getItem(BACKUP_KEY) || undefined;
  } catch {
    return undefined; // storage unavailable
  }
}

/** For the chat WebSocket, which may connect before the visitor cookie exists. */
export const visitorId = () => backup();

function externalReferrer(): string {
  try {
    const u = new URL(document.referrer);
    return u.origin === location.origin ? "" : u.origin + u.pathname;
  } catch {
    return "";
  }
}

let device: Promise<{ client: ReturnType<typeof clientInfo>; fingerprint: string }> | undefined;
let referrer: string | undefined;
let queue: Promise<void> = Promise.resolve();

async function send(path: string, adminToken: string) {
  try {
    device ??= (async () => {
      const client = clientInfo();
      const [hints, hash] = await Promise.all([deviceHints(), fingerprint(client)]);
      return { client: { ...client, ...hints }, fingerprint: hash };
    })();
    const from = referrer ?? externalReferrer(); // only the first page came from another site
    referrer = "";
    const resp = await fetch(`${BASE}visits/`, {
      method: "POST",
      credentials: "include",
      keepalive: true, // still sent when the visitor leaves straight away
      headers: { "Content-Type": "application/json", ...(adminToken && { token: adminToken }) },
      body: JSON.stringify({ id: backup(), path, referrer: from, ...(await device) }),
    });
    if (resp.ok) backup((await resp.json())?.data?.id);
  } catch {
    /* the log must never disturb the site */
  }
}

/** One at a time, so the first page's cookie is set before the second is reported. */
export function reportVisit(pathname: string) {
  const path = maskPath(pathname);
  // The server skips /admin pages while this session is valid; signed out or expired, they are logged.
  const adminToken = /^\/+admin(\/|$)/i.test(path) ? readPanelToken() : "";
  queue = queue.then(() => send(path, adminToken));
}
