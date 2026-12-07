import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(query: string, headers: Record<string, string> = {}): Request {
  return new Request(`http://localhost/api/candidates/search${query}`, { headers });
}

const AUTH_HEADERS = {
  "X-Loxo-Api-Key": "good-key",
  "X-Loxo-Agency-Slug": "acme-staffing",
};

describe("GET /api/candidates/search", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("returns 400 when no credentials are present", async () => {
    const { GET } = await import("../../../src/app/api/candidates/search/route");
    const res = await GET(mockRequest(""));
    expect(res.status).toBe(400);
  });

  test("passes parsed query-string filters through to searchCandidates and returns candidates", async () => {
    const searchCandidates = vi.fn().mockResolvedValue([
      {
        id: "1",
        personId: "1",
        name: "A",
        email: "a@x.com",
        phone: "",
        currentStageId: "",
        ranking: "A+",
        listIds: [],
      },
    ]);
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({ searchCandidates }),
    }));
    vi.resetModules();
    const { GET } = await import("../../../src/app/api/candidates/search/route");

    const res = await GET(
      mockRequest(
        "?ownerIds=1&ownerIds=2&jobStatusIds=5&workflowStageIds=9&excludeRejected=true",
        AUTH_HEADERS
      )
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.candidates).toHaveLength(1);
    expect(searchCandidates).toHaveBeenCalledWith({
      ownerIds: ["1", "2"],
      jobStatusIds: ["5"],
      workflowStageIds: ["9"],
      excludeRejected: true,
    });
  });
});
