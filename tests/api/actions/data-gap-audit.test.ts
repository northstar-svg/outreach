import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/actions/data-gap-audit", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const CANDIDATES = [
  { id: "cand-1", name: "A", email: "a@x.com", phone: "555-1", currentStageId: "", currentStageEnteredAt: "" },
  { id: "cand-2", name: "B", email: "", phone: "555-2", currentStageId: "", currentStageEnteredAt: "" },
  { id: "cand-3", name: "C", email: "c@x.com", phone: "", currentStageId: "", currentStageEnteredAt: "" },
  { id: "cand-4", name: "D", email: "", phone: "555-4", currentStageId: "", currentStageEnteredAt: "" },
  { id: "cand-5", name: "E", email: "e@x.com", phone: "555-5", currentStageId: "", currentStageEnteredAt: "" },
];

describe("POST /api/actions/data-gap-audit", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("returns exactly the candidates missing email (2 of 5)", async () => {
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getSavedSearchCandidates: vi.fn().mockResolvedValue(CANDIDATES),
      }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/data-gap-audit/route");

    const res = await POST(
      mockRequest({ savedSearchId: "search-1", field: "email" }, { "X-Loxo-Api-Key": "good-key" })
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
      mockRequest({ savedSearchId: "search-1", field: "fax" }, { "X-Loxo-Api-Key": "good-key" })
    );
    expect(res.status).toBe(400);
  });

  test("returns 400 when no X-Loxo-Api-Key header is present", async () => {
    const { POST } = await import("../../../src/app/api/actions/data-gap-audit/route");
    const res = await POST(mockRequest({ savedSearchId: "search-1", field: "email" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Connect your Loxo account first" });
  });
});
