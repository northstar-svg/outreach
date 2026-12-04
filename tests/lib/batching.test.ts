import { describe, expect, test } from "vitest";
import {
  chunkArray,
  validateCampaignBatchSize,
  CAMPAIGN_BATCH_MIN,
  CAMPAIGN_BATCH_DEFAULT,
  CAMPAIGN_BATCH_MAX,
  STAGE_MOVE_BATCH_DEFAULT,
} from "../../src/lib/batching";

describe("chunkArray", () => {
  test("splits 240 items with size 100 into [100, 100, 40]-length chunks", () => {
    const items = Array.from({ length: 240 }, (_, i) => i);
    const chunks = chunkArray(items, 100);
    expect(chunks.map((c) => c.length)).toEqual([100, 100, 40]);
  });

  test("returns [] for an empty array", () => {
    expect(chunkArray([], 100)).toEqual([]);
  });

  test("throws instead of looping forever for a size of 0", () => {
    expect(() => chunkArray([1, 2, 3], 0)).toThrow(/positive integer/i);
  });

  test("throws for a negative size", () => {
    expect(() => chunkArray([1, 2, 3], -5)).toThrow(/positive integer/i);
  });

  test("throws for a non-integer size", () => {
    expect(() => chunkArray([1, 2, 3], 1.5)).toThrow(/positive integer/i);
  });

  test("throws for a NaN size", () => {
    expect(() => chunkArray([1, 2, 3], Number.NaN)).toThrow(/positive integer/i);
  });
});

describe("validateCampaignBatchSize", () => {
  test("rejects a size below the minimum, mentioning the 20-100 range", () => {
    const result = validateCampaignBatchSize(10);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/20-100|20 and 100|20 to 100/);
  });

  test("rejects a size above the maximum, mentioning the 20-100 range", () => {
    const result = validateCampaignBatchSize(150);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/20-100|20 and 100|20 to 100/);
  });

  test("accepts the default size of 50", () => {
    const result = validateCampaignBatchSize(50);
    expect(result.valid).toBe(true);
  });

  test("rejects NaN, mentioning the 20-100 range", () => {
    const result = validateCampaignBatchSize(Number.NaN);
    expect(result.valid).toBe(false);
    expect(result.message).toMatch(/20-100|20 and 100|20 to 100/);
  });

  test("rejects a non-integer size", () => {
    const result = validateCampaignBatchSize(50.5);
    expect(result.valid).toBe(false);
  });
});

describe("guardrail constants", () => {
  test("have the values the design specifies", () => {
    expect(CAMPAIGN_BATCH_MIN).toBe(20);
    expect(CAMPAIGN_BATCH_DEFAULT).toBe(50);
    expect(CAMPAIGN_BATCH_MAX).toBe(100);
    expect(STAGE_MOVE_BATCH_DEFAULT).toBe(100);
  });
});
