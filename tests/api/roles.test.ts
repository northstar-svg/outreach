import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../src/lib/loxo/factory";

function mockRequest(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/roles", { headers });
}

describe("GET /api/roles", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("returns 400 when no X-Loxo-Api-Key header is present", async () => {
    const { GET } = await import("../../src/app/api/roles/route");
    const res = await GET(mockRequest());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Connect your Loxo account first",
    });
  });

  test("returns 401 when the Loxo client throws LoxoAuthError", async () => {
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        listOpenJobs: vi.fn().mockRejectedValue(new LoxoAuthError(401, "bad key")),
      }),
    }));
    vi.resetModules();
    // Import LoxoAuthError only after resetModules, from the same fresh
    // module registry the route's own import will resolve against —
    // otherwise this is a different class instance and `instanceof` fails.
    const { LoxoAuthError } = await import("../../src/lib/loxo/client");
    const { GET } = await import("../../src/app/api/roles/route");
    const res = await GET(mockRequest({ "X-Loxo-Api-Key": "bad-key" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: "Your Loxo key was rejected — please re-enter it",
    });
  });

  test("returns roles computed from mocked LoxoClient responses", async () => {
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        listOpenJobs: vi.fn().mockResolvedValue([
          { id: "job-1", title: "Senior Engineer", status: "Open" },
        ]),
        getJobCandidates: vi.fn().mockResolvedValue([
          { id: "cand-1", name: "A", email: "a@x.com", phone: "", currentStageId: "stage-1", currentStageEnteredAt: "" },
          { id: "cand-2", name: "B", email: "b@x.com", phone: "", currentStageId: "stage-2", currentStageEnteredAt: "" },
        ]),
        listWorkflowStages: vi.fn().mockResolvedValue([
          { id: "stage-1", name: "Sourced" },
          { id: "stage-2", name: "Interviewing" },
        ]),
        listCampaigns: vi.fn().mockResolvedValue([{ id: "camp-1", name: "Outreach" }]),
        getCampaignRecipients: vi.fn().mockResolvedValue([
          { candidateId: "cand-1", sentAt: "2026-01-01", repliedAt: "2026-01-02" },
          { candidateId: "cand-2", sentAt: "2026-01-01", repliedAt: null },
          { candidateId: "cand-unrelated", sentAt: "2026-01-01", repliedAt: "2026-01-02" },
        ]),
      }),
    }));
    vi.resetModules();
    const { GET } = await import("../../src/app/api/roles/route");
    const res = await GET(mockRequest({ "X-Loxo-Api-Key": "good-key" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      roles: [
        {
          roleId: "job-1",
          title: "Senior Engineer",
          replyRate: 50,
          stageCounts: { Sourced: 1, Interviewing: 1 },
        },
      ],
    });
  });
});
