import { describe, expect, it } from "vitest";
import { band, type Score } from "@/lib/indiaApi";

const score = (rank: number | null, out_of: number | null) => ({ rank, out_of }) as Score;

describe("india index colours", () => {
  it("goes from best (0) to worst (4)", () => {
    expect([1, 7, 14, 20, 28].map((r) => band(score(r, 28)))).toEqual([0, 1, 2, 3, 4]);
    expect([1, 2].map((r) => band(score(r, 2)))).toEqual([0, 4]);
  });
  it("has no colour without a usable rank", () => {
    expect([undefined, score(null, null), score(1, 1)].map(band)).toEqual([null, null, null]);
  });
});
