import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/actions/data-gap-audit", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const AUTH_HEADERS = {
  "X-Loxo-Api-Key": "good-key",
  "X-Loxo-Agency-Slug": "acme-staffing",
};

const CANDIDATES = [
  { id: "cand-1", personId: "p1", name: "A", email: "a@x.com", phone: "555-1", currentStageId: "" },
  { id: "cand-2", personId: "p2", name: "B", email: "", phone: "555-2", currentStageId: "" },
  { id: "cand-3", personId: "p3", name: "C", email: "c@x.com", phone: "", currentStageId: "" },
  { id: "cand-4", personId: "p4", name: "D", email: null, phone: "555-4", currentStageId: "" },
  { id: "cand-5", personId: "p5", name: "E", email: "e@x.com", phone: "555-5", currentStageId: "" },
];

describe("POST /api/actions/data-gap-audit", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("returns exactly the candidates missing email (3 of 5), treating null the same as empty", async () => {
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getSavedSearchCandidates: vi.fn().mockResolvedValue(CANDIDATES),
      }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/data-gap-audit/route");

    const res = await POST(
      mockRequest({ savedSearchId: "search-1", field: "email" }, AUTH_HEADERS)
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.missing).toEqual([
      { candidateId: "cand-2", name: "B" },
      { candidateId: "cand-4", name: "D" },
    ]);
  });

  test("returns 400 for an unknown field value", async () => {
    const { POST } = await import("../../../src/app/api/actions/data-gap-audit/route");
    const res = await POST(
      mockRequest({ savedSearchId: "search-1", field: "fax" }, AUTH_HEADERS)
    );
    expect(res.status).toBe(400);
  });

  test("returns 400 when no credentials are present", async () => {
    const { POST } = await import("../../../src/app/api/actions/data-gap-audit/route");
    const res = await POST(mockRequest({ savedSearchId: "search-1", field: "email" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Connect your Loxo account first" });
  });
});
