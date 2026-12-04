import { describe, expect, test } from "vitest";
import { computeReplyRate, isOpenJobStatus, replyRateColor } from "../../src/lib/metrics";

describe("computeReplyRate", () => {
  test("returns 0 for zero sent, not NaN/Infinity", () => {
    expect(computeReplyRate(0, 0)).toBe(0);
  });

  test("returns 30 for 10 sent / 3 replied", () => {
    expect(computeReplyRate(10, 3)).toBe(30);
  });
});

describe("isOpenJobStatus", () => {
  test("matches case-insensitively", () => {
    expect(isOpenJobStatus("OPEN", ["Open"])).toBe(true);
  });

  test("does not match a status outside the open list", () => {
    expect(isOpenJobStatus("Closed", ["Open"])).toBe(false);
  });
});

describe("replyRateColor", () => {
  test("15 is red", () => {
    expect(replyRateColor(15)).toBe("red");
  });

  test("30 is yellow", () => {
    expect(replyRateColor(30)).toBe("yellow");
  });

  test("50 is green", () => {
    expect(replyRateColor(50)).toBe("green");
  });
});
