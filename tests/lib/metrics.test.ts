import { describe, expect, test } from "vitest";
import { computeReplyRate, isOpenJobStatus, replyRateColor } from "../../src/lib/metrics";
import type { LoxoCampaignRecipient } from "../../src/lib/loxo/types";

function recipient(sent: boolean, replied: boolean): LoxoCampaignRecipient {
  return {
    candidateId: "c1",
    sentAt: sent ? "2026-01-01T00:00:00Z" : null,
    repliedAt: replied ? "2026-01-02T00:00:00Z" : null,
  };
}

describe("computeReplyRate", () => {
  test("returns 0 for an empty list, not NaN", () => {
    expect(computeReplyRate([])).toBe(0);
  });

  test("returns 30 for 10 sent / 3 replied", () => {
    const recipients: LoxoCampaignRecipient[] = [
      ...Array.from({ length: 3 }, () => recipient(true, true)),
      ...Array.from({ length: 7 }, () => recipient(true, false)),
    ];
    expect(computeReplyRate(recipients)).toBe(30);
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
