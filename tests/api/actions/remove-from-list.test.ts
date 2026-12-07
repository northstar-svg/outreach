import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/actions/remove-from-list", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const AUTH_HEADERS = {
  "X-Loxo-Api-Key": "good-key",
  "X-Loxo-Agency-Slug": "acme-staffing",
};

describe("POST /api/actions/remove-from-list", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
    vi.restoreAllMocks();
  });

  test("returns 400 when listId or personIds is missing", async () => {
    const { POST } = await import("../../../src/app/api/actions/remove-from-list/route");
    const res = await POST(mockRequest({ personIds: ["p1"] }, AUTH_HEADERS));
    expect(res.status).toBe(400);

    const res2 = await POST(mockRequest({ listId: "list1", personIds: [] }, AUTH_HEADERS));
    expect(res2.status).toBe(400);
  });

  test("removes every person and reports succeeded/failed counts", async () => {
    const removePersonFromList = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("not a member of that list"))
      .mockResolvedValueOnce(undefined);

    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({ removePersonFromList }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/remove-from-list/route");

    const res = await POST(
      mockRequest({ listId: "list1", personIds: ["p1", "p2", "p3"] }, AUTH_HEADERS)
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(3);
    expect(body.succeeded).toBe(2);
    expect(body.failed).toBe(1);
    expect(body.failures).toEqual([{ candidateId: "p2", error: "not a member of that list" }]);
    expect(removePersonFromList).toHaveBeenCalledWith("p1", "list1");
  });

  test("never leaks a raw Loxo error body through a per-person failure message", async () => {
    vi.resetModules();
    const { LoxoApiError } = await import("../../../src/lib/loxo/client");
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        removePersonFromList: vi
          .fn()
          .mockRejectedValue(new LoxoApiError(500, "<html>internal stack trace detail</html>")),
      }),
    }));
    const { POST } = await import("../../../src/app/api/actions/remove-from-list/route");

    const res = await POST(mockRequest({ listId: "list1", personIds: ["p1"] }, AUTH_HEADERS));

    const body = await res.json();
    expect(body.failures[0].error).not.toContain("internal stack trace detail");
    expect(body.failures[0].error).toContain("500");
  });
});
