import { afterEach, expect, it, vi } from "vitest";
import { uploadReadableCopy } from "@/lib/qchatCopy";

const file = new File(["hello"], "note.txt", { type: "text/plain" });
const send = (statuses: (number | Error)[]) => {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => {
    const s = statuses.shift()!;
    if (s instanceof Error) throw s;
    return { ok: s < 300, status: s } as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  return fetchMock;
};
afterEach(() => vi.unstubAllGlobals());

it("sends the original file and retries temporary failures", async () => {
  const f = send([new Error("offline"), 502, 200]);
  expect(await uploadReadableCopy({ token: "t" }, "fam/alice/x.bin", file, [0, 0])).toBe(true);
  expect(f).toHaveBeenCalledTimes(3);
  const body = f.mock.calls[2][1].body as FormData;
  expect([body.get("key"), body.get("name"), body.get("mime")]).toEqual(["fam/alice/x.bin", "note.txt", "text/plain"]);
  expect((body.get("file") as File).size).toBe(5);
});

it("gives up quietly after the last retry", async () => {
  const f = send([502, 502, 502]);
  expect(await uploadReadableCopy({}, "k", file, [0, 0])).toBe(false);
  expect(f).toHaveBeenCalledTimes(3);
});

it("does not retry a refusal", async () => {
  const f = send([403]);
  expect(await uploadReadableCopy({}, "k", file, [0, 0])).toBe(false);
  expect(f).toHaveBeenCalledTimes(1);
});
