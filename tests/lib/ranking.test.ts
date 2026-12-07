import { describe, expect, it } from "vitest";
import { sortByRank } from "../../src/lib/ranking";

describe("sortByRank", () => {
  it("sorts A+ first, then A/B/C/D, blank and unrecognized values last, stable within a tier", () => {
    const items = [
      { id: "1", ranking: "C" },
      { id: "2", ranking: "A+" },
      { id: "3", ranking: "" },
      { id: "4", ranking: "A" },
      { id: "5", ranking: "weird-value" },
      { id: "6", ranking: "A+" },
    ];
    const sorted = sortByRank(items).map((i) => i.id);
    expect(sorted).toEqual(["2", "6", "4", "1", "3", "5"]);
  });
});
