import { webcrypto } from "node:crypto";
import { Blob as NodeBlob } from "node:buffer";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { deriveKeys, encryptFile, encryptMessage, type QChatKeys } from "@/lib/qchatCrypto";
import { TransferDialog } from "@/pages/qchat/QChatTransfer";

type Stored = { key: string; blob: Blob; meta: string | null; transferred: boolean };
let keys: QChatKeys;
let oldKeys: QChatKeys;
let stored: Stored[];
let uploads: { key: string; name: string; mime: string; text: string }[];
let sent: string[];

const json = (data: unknown, status = 200) =>
  ({ ok: status < 300, status, json: async () => ({ data }) }) as unknown as Response;

const adminFetch = vi.fn(async (path: string, init?: RequestInit) => {
  sent.push(path);
  if (init?.method === "POST") {
    const body = init.body as unknown as FakeForm;
    const get = (k: string) => String(body.values[k]);
    sent.push(get("key"), get("name"), get("mime"));
    uploads.push({
      key: get("key"), name: get("name"), mime: get("mime"), text: await (body.values.file as Blob).text(),
    });
    return json({});
  }
  const key = new URLSearchParams(path.split("?")[1]).get("key");
  if (key) return { ok: true, status: 200, blob: async () => stored.find((f) => f.key === key)!.blob } as Response;
  return json({
    folder: "qchat-decrypted/fam/",
    files: stored.map((f) => ({ key: f.key, size: f.blob.size, meta: f.meta, transferred: f.transferred })),
  });
});

// jsdom's Blob can't be read and its FormData rejects Node's Blob.
class FakeForm {
  values: Record<string, unknown> = {};
  append(k: string, v: unknown) {
    this.values[k] = v;
  }
}

const add = async (k: QChatKeys, key: string, text: string, name: string | null, transferred = false) =>
  stored.push({
    key,
    blob: await encryptFile(k, new Blob([text])),
    meta: name && (await encryptMessage(k, JSON.stringify({ t: "file", mime: "", name, size: text.length }))),
    transferred,
  });

const run = (code: string) => {
  render(<TransferDialog chat="fam" adminFetch={adminFetch} keepAlive={() => {}} onClose={() => {}} />);
  fireEvent.change(screen.getByLabelText(/chat password/i), { target: { value: code } });
  fireEvent.click(screen.getByRole("button", { name: "Transfer" }));
};

describe("QuickChat transfer", () => {
  beforeAll(async () => {
    vi.stubGlobal("crypto", webcrypto);
    vi.stubGlobal("Blob", NodeBlob);
    vi.stubGlobal("FormData", FakeForm);
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true });
    [keys, oldKeys] = await Promise.all([deriveKeys("1234", "fam"), deriveKeys("9999", "fam")]);
  });
  beforeEach(() => {
    stored = [];
    uploads = [];
    sent = [];
    adminFetch.mockClear();
  });
  afterEach(cleanup);

  it("uploads decrypted files, skips done ones and reports undecryptable ones", async () => {
    await add(keys, "a", "hello", "note.txt");
    await add(keys, "b", "a photo", "pic.JPG");
    await add(keys, "c", "no meta", null);
    await add(keys, "d", "done before", "done.txt", true);
    await add(oldKeys, "e", "old code", "old.txt");
    await add(oldKeys, "f", "old code, no meta", null);
    run("1234");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("3 files saved to"), { timeout: 8000 });
    expect(uploads).toEqual([
      { key: "a", name: "note.txt", mime: "application/octet-stream", text: "hello" },
      { key: "b", name: "pic.JPG", mime: "image/jpeg", text: "a photo" },
      { key: "c", name: "file", mime: "", text: "no meta" },
    ]);
    expect(screen.getByRole("status")).toHaveTextContent("1 file already transferred");
    expect(screen.getByRole("status")).toHaveTextContent("2 files could not be decrypted");
    expect(sent.join("|")).not.toContain("1234"); // the chat code stays in the browser
  }, 15000);

  it("uploads nothing with a wrong code", async () => {
    await add(keys, "a", "hello", "note.txt");
    run("0000");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("1 file could not be decrypted"), {
      timeout: 8000,
    });
    expect(uploads).toEqual([]);
  }, 15000);
});
