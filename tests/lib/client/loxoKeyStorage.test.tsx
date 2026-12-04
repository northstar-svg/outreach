import { beforeEach, describe, expect, it } from "vitest";
import {
  clearLoxoKey,
  getLoxoAgencySlug,
  getLoxoKey,
  saveLoxoCredentials,
} from "../../../src/lib/client/loxoKeyStorage";

describe("loxoKeyStorage", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("saveLoxoCredentials then getLoxoKey/getLoxoAgencySlug round-trip the values", () => {
    saveLoxoCredentials("test-key-123", "acme-staffing");

    expect(getLoxoKey()).toBe("test-key-123");
    expect(getLoxoAgencySlug()).toBe("acme-staffing");
  });

  it("clearLoxoKey makes subsequent getLoxoKey/getLoxoAgencySlug return null", () => {
    saveLoxoCredentials("test-key-123", "acme-staffing");
    clearLoxoKey();

    expect(getLoxoKey()).toBeNull();
    expect(getLoxoAgencySlug()).toBeNull();
  });

  it("getLoxoKey returns null when window is not defined (SSR)", () => {
    const originalWindow = globalThis.window;
    // @ts-expect-error -- simulate a server environment for this one assertion
    delete globalThis.window;

    try {
      expect(getLoxoKey()).toBeNull();
      expect(getLoxoAgencySlug()).toBeNull();
    } finally {
      globalThis.window = originalWindow;
    }
  });
});
