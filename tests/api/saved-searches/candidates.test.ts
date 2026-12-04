import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/saved-searches/search-1/candidates", { headers });
}

describe("GET /api/saved-searches/[savedSearchId]/candidates", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("returns 400 when no credentials are present", async () => {
    const { GET } = await import(
      "../../../src/app/api/saved-searches/[savedSearchId]/candidates/route"
    );
    const res = await GET(mockRequest(), {
      params: Promise.resolve({ savedSearchId: "search-1" }),
    });
    expect(res.status).toBe(400);
  });

  test("returns the saved search's candidates", async () => {
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getSavedSearchCandidates: vi.fn().mockResolvedValue([
          { id: "cand-1", personId: "person-1", name: "A", email: "a@x.com", phone: "", currentStageId: "" },
          { id: "cand-2", personId: "person-2", name: "B", email: "b@x.com", phone: "", currentStageId: "" },
        ]),
      }),
    }));
    vi.resetModules();
    const { GET } = await import(
      "../../../src/app/api/saved-searches/[savedSearchId]/candidates/route"
    );

    const res = await GET(
      mockRequest({ "X-Loxo-Api-Key": "good-key", "X-Loxo-Agency-Slug": "acme-staffing" }),
      { params: Promise.resolve({ savedSearchId: "search-1" }) }
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      candidates: [
        { id: "cand-1", personId: "person-1", name: "A", email: "a@x.com", phone: "", currentStageId: "" },
        { id: "cand-2", personId: "person-2", name: "B", email: "b@x.com", phone: "", currentStageId: "" },
      ],
    });
  });
});
