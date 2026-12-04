import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../src/lib/loxo/factory";

function mockRequest(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/roles", { headers });
}

const AUTH_HEADERS = {
  "X-Loxo-Api-Key": "good-key",
  "X-Loxo-Agency-Slug": "acme-staffing",
};

describe("GET /api/roles", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("returns 400 when no credentials are present", async () => {
    const { GET } = await import("../../src/app/api/roles/route");
    const res = await GET(mockRequest());
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: "Connect your Loxo account first",
    });
  });

  test("returns 400 when the api key is present but the agency slug is missing", async () => {
    const { GET } = await import("../../src/app/api/roles/route");
    const res = await GET(mockRequest({ "X-Loxo-Api-Key": "good-key" }));
    expect(res.status).toBe(400);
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
    const res = await GET(mockRequest(AUTH_HEADERS));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      error: "Your Loxo key was rejected — please re-enter it",
    });
  });

  test("returns roles computed from mocked LoxoClient responses, scoping campaigns to the job", async () => {
    const listCampaigns = vi.fn().mockResolvedValue([{ id: "camp-1", name: "Outreach" }]);
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        listOpenJobs: vi.fn().mockResolvedValue([
          { id: "job-1", title: "Senior Engineer", status: "Active" },
        ]),
        getJobCandidates: vi.fn().mockResolvedValue([
          { id: "cand-1", personId: "person-1", name: "A", email: "a@x.com", phone: "", currentStageId: "stage-1" },
          { id: "cand-2", personId: "person-2", name: "B", email: "b@x.com", phone: "", currentStageId: "stage-2" },
        ]),
        listWorkflowStages: vi.fn().mockResolvedValue([
          { id: "stage-1", name: "Sourced" },
          { id: "stage-2", name: "Interviewing" },
        ]),
        listCampaigns,
        getCampaignRecipientPersonIds: vi.fn().mockResolvedValue(["person-1", "person-2"]),
        getRespondedPersonIds: vi.fn().mockResolvedValue(new Set(["person-1"])),
      }),
    }));
    vi.resetModules();
    const { GET } = await import("../../src/app/api/roles/route");
    const res = await GET(mockRequest(AUTH_HEADERS));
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
    expect(listCampaigns).toHaveBeenCalledWith("job-1");
  });

  test("returns 0% reply rate, not NaN, for a role with zero campaign sends", async () => {
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        listOpenJobs: vi.fn().mockResolvedValue([
          { id: "job-1", title: "Senior Engineer", status: "Active" },
        ]),
        getJobCandidates: vi.fn().mockResolvedValue([]),
        listWorkflowStages: vi.fn().mockResolvedValue([]),
        listCampaigns: vi.fn().mockResolvedValue([]),
        getCampaignRecipientPersonIds: vi.fn(),
        getRespondedPersonIds: vi.fn().mockResolvedValue(new Set()),
      }),
    }));
    vi.resetModules();
    const { GET } = await import("../../src/app/api/roles/route");
    const res = await GET(mockRequest(AUTH_HEADERS));
    const body = await res.json();
    expect(body.roles[0].replyRate).toBe(0);
  });
});
