/**
 * After a QuickChat file is sent, its readable version is stored in S3 under qchat-decrypted/ too
 * (the server only gets ciphertext in the normal upload and can't decrypt it itself).
 * Runs in the background: it never blocks or fails the message. The chat page tells users about it.
 */
import ApiClient from "@/lib/api";

const COPY_PATH = "qchat/files/copy/";
const RETRY_DELAYS_MS = [2_000, 10_000];

export const uploadReadableCopy = async (
  headers: Record<string, string>,
  key: string,
  file: File,
  delays = RETRY_DELAYS_MS
): Promise<boolean> => {
  for (let attempt = 0; ; attempt++) {
    try {
      const form = new FormData();
      form.append("key", key);
      form.append("name", file.name);
      form.append("mime", file.type);
      form.append("file", file, "file");
      const resp = await fetch(ApiClient.buildFullUrl(COPY_PATH), {
        credentials: "include", method: "POST", headers, body: form,
      });
      if (resp.ok) return true;
      if (resp.status < 500) break; // refused: trying again won't help
    } catch {
      /* network error: retry */
    }
    if (attempt >= delays.length) break;
    await new Promise((r) => setTimeout(r, delays[attempt]));
  }
  console.warn("Readable copy of the file was not stored");
  return false;
};
