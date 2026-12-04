import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiFetch, NoLoxoKeyError } from "../../../src/lib/client/apiFetch";
import { clearLoxoKey, saveLoxoKey } from "../../../src/lib/client/loxoKeyStorage";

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

  it("calls fetch with an X-Loxo-Api-Key header matching the stored key", async () => {
    saveLoxoKey("stored-key-abc");

    await apiFetch("/api/people");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0];
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("X-Loxo-Api-Key")).toBe("stored-key-abc");
  });

  it("throws NoLoxoKeyError without calling fetch when no key is stored", async () => {
    clearLoxoKey();

    await expect(apiFetch("/api/people")).rejects.toBeInstanceOf(NoLoxoKeyError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
