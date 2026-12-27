import { beforeEach, describe, expect, it, vi } from "vitest";
import { maskPath, reportVisit } from "@/lib/visits";

describe("visits", () => {
  beforeEach(() => localStorage.clear());

  it("never reports a notepad code", () => {
    expect(maskPath("/textbox/my-secret")).toBe("/textbox/***");
    expect(maskPath("//TextBox//my-secret/x")).toBe("/textbox/***");
    expect(maskPath("/textbox")).toBe("/textbox");
    expect(maskPath("/qchat/room/bob")).toBe("/qchat/room/bob");
  });

  it("sends the admin session only for /admin pages", async () => {
    sessionStorage.setItem("admin_panel_session", "ap.x");
    const tokens: unknown[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      tokens.push((init.headers as Record<string, string>).token);
      return new Response("{}", { status: 200 });
    });
    ["/admin/ai", "/blog"].forEach(reportVisit);
    await vi.waitFor(() => expect(tokens).toEqual(["ap.x", undefined]));
    sessionStorage.clear();
    vi.unstubAllGlobals();
  });

  it("reports pages in order, keeps the id, and survives a dead server", async () => {
    const bodies: Record<string, unknown>[] = [];
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)));
      if (bodies.length === 2) throw new Error("offline");
      return new Response(JSON.stringify({ data: { id: "abc" } }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    ["/", "/blog", "/stocks"].forEach(reportVisit);
    await vi.waitFor(() => expect(bodies).toHaveLength(3));
    expect(bodies.map((b) => b.path)).toEqual(["/", "/blog", "/stocks"]);
    expect(bodies.map((b) => b.id)).toEqual([undefined, "abc", "abc"]);
    expect(fetchMock.mock.calls[0][1].credentials).toBe("include");
    vi.unstubAllGlobals();
  });
});
