import { describe, expect, it } from "vitest";
import { RRF_K, reciprocalRankFusion } from "../../src/search/rrf.js";

describe("reciprocalRankFusion", () => {
  it("scores 1/(k+rank) summed across rankings, highest first", () => {
    const fused = reciprocalRankFusion([
      ["a", "b", "c"],
      ["b", "d"],
    ]);
    expect(fused.map((entry) => entry.id)).toEqual(["b", "a", "d", "c"]);
    expect(fused[0]?.score).toBeCloseTo(1 / (RRF_K + 2) + 1 / (RRF_K + 1), 12);
    expect(fused[1]?.score).toBeCloseTo(1 / (RRF_K + 1), 12);
    expect(fused[2]?.score).toBeCloseTo(1 / (RRF_K + 2), 12);
    expect(fused[3]?.score).toBeCloseTo(1 / (RRF_K + 3), 12);
  });

  it("keeps first-seen order on ties and handles empty input", () => {
    expect(reciprocalRankFusion([["x"], ["y"]]).map((entry) => entry.id)).toEqual(["x", "y"]);
    expect(reciprocalRankFusion([[], []])).toEqual([]);
  });

  it("uses k = 60 by default", () => {
    expect(RRF_K).toBe(60);
    expect(reciprocalRankFusion([["only"]])[0]?.score).toBeCloseTo(1 / 61, 12);
  });
});
