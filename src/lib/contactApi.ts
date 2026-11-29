/** Client for the public "Get in Touch" form (backend arp/contact/). Reading/deleting is in the admin panel (panelApi). */
const BASE: string = import.meta.env.VITE_API_BASE_URL; // e.g. http://localhost:8000/arp/

export async function sendContactMessage(body: { name: string; email: string; message: string }): Promise<void> {
  let resp: Response;
  try {
    resp = await fetch(`${BASE}contact/`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error("Could not reach the server. Please try again.");
  }
  if (!resp.ok) {
    const json = await resp.json().catch(() => null);
    throw new Error(String(json?.messages?.[0] ?? "Could not send your message. Please try again."));
  }
}
