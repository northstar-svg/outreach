import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, NoLoxoKeyError } from "../../../src/lib/client/apiFetch";
import {
  clearLoxoKey,
  saveLoxoCredentials,
} from "../../../src/lib/client/loxoKeyStorage";

describe("apiFetch", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    window.localStorage.clear();
    fetchMock = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("calls fetch with X-Loxo-Api-Key and X-Loxo-Agency-Slug headers matching storage", async () => {
    saveLoxoCredentials("stored-key-abc", "acme-staffing");

    await apiFetch("/api/people");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("X-Loxo-Api-Key")).toBe("stored-key-abc");
    expect(headers.get("X-Loxo-Agency-Slug")).toBe("acme-staffing");
  });

  it("throws NoLoxoKeyError without calling fetch when no key is stored", async () => {
    clearLoxoKey();

    await expect(apiFetch("/api/people")).rejects.toBeInstanceOf(NoLoxoKeyError);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("throws NoLoxoKeyError without calling fetch when the key is stored but the agency slug is missing", async () => {
    saveLoxoCredentials("stored-key-abc", "");

    await expect(apiFetch("/api/people")).rejects.toBeInstanceOf(NoLoxoKeyError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
