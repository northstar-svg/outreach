import { beforeEach, describe, expect, it } from "vitest";
import {
  clearLoxoKey,
  getLoxoKey,
  saveLoxoKey,
} from "../../../src/lib/client/loxoKeyStorage";

describe("loxoKeyStorage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("saveLoxoKey then getLoxoKey round-trips the value", () => {
    saveLoxoKey("test-key-123");

    expect(getLoxoKey()).toBe("test-key-123");
  });

  it("clearLoxoKey makes a subsequent getLoxoKey return null", () => {
    saveLoxoKey("test-key-123");
    clearLoxoKey();

    expect(getLoxoKey()).toBeNull();
  });
});
