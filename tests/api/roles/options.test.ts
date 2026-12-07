import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/roles/job-1/options", { headers });
}

const AUTH_HEADERS = {
  "X-Loxo-Api-Key": "good-key",
  "X-Loxo-Agency-Slug": "acme-staffing",
};

describe("GET /api/roles/[roleId]/options", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("returns 400 when no credentials are present", async () => {
    const { GET } = await import("../../../src/app/api/roles/[roleId]/options/route");
    const res = await GET(mockRequest(), { params: Promise.resolve({ roleId: "job-1" }) });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Connect your Loxo account first" });
  });

  test("returns saved searches, all campaigns (unscoped by job), and this role's workflow stages", async () => {
    const listCampaigns = vi.fn().mockResolvedValue([{ id: "camp-1", name: "Outreach" }]);
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        listSavedSearches: vi.fn().mockResolvedValue([{ id: "search-1", name: "All open" }]),
        listCampaigns,
        listWorkflowStages: vi.fn().mockResolvedValue([{ id: "stage-1", name: "Shortlisted" }]),
        listUsers: vi.fn().mockResolvedValue([{ id: "user-1", name: "Alex" }]),
        listJobStatuses: vi.fn().mockResolvedValue([{ id: "status-1", name: "Active" }]),
        listOpenJobs: vi.fn().mockResolvedValue([
          { id: "job-1", title: "This role", status: "Active" },
          { id: "job-2", title: "Other role", status: "Active" },
        ]),
      }),
    }));
    vi.resetModules();
    const { GET } = await import("../../../src/app/api/roles/[roleId]/options/route");

    const res = await GET(mockRequest(AUTH_HEADERS), {
      params: Promise.resolve({ roleId: "job-1" }),
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      savedSearches: [{ id: "search-1", name: "All open" }],
      campaigns: [{ id: "camp-1", name: "Outreach" }],
      workflowStages: [{ id: "stage-1", name: "Shortlisted" }],
      owners: [{ id: "user-1", name: "Alex" }],
      jobStatuses: [{ id: "status-1", name: "Active" }],
      jobs: [{ id: "job-2", name: "Other role" }],
    });
    expect(listCampaigns).toHaveBeenCalledWith();
  });

  test("excludes closed/filled jobs from the add-to-job target list", async () => {
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        listSavedSearches: vi.fn().mockResolvedValue([]),
        listCampaigns: vi.fn().mockResolvedValue([]),
        listWorkflowStages: vi.fn().mockResolvedValue([]),
        listUsers: vi.fn().mockResolvedValue([]),
        listJobStatuses: vi.fn().mockResolvedValue([]),
        listOpenJobs: vi.fn().mockResolvedValue([
          { id: "job-2", title: "Open role", status: "Active" },
          { id: "job-3", title: "Closed role", status: "Closed" },
        ]),
      }),
    }));
    vi.resetModules();
    const { GET } = await import("../../../src/app/api/roles/[roleId]/options/route");

    const res = await GET(mockRequest(AUTH_HEADERS), {
      params: Promise.resolve({ roleId: "job-1" }),
    });

    const body = await res.json();
    expect(body.jobs).toEqual([{ id: "job-2", name: "Open role" }]);
  });

  test("still returns the existing options when one of the new lookups (owners/jobStatuses/jobs) fails", async () => {
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        listSavedSearches: vi.fn().mockResolvedValue([{ id: "search-1", name: "All open" }]),
        listCampaigns: vi.fn().mockResolvedValue([]),
        listWorkflowStages: vi.fn().mockResolvedValue([]),
        listUsers: vi.fn().mockRejectedValue(new Error("403 forbidden for non-admin key")),
        listJobStatuses: vi.fn().mockResolvedValue([{ id: "status-1", name: "Active" }]),
        listOpenJobs: vi.fn().mockResolvedValue([]),
      }),
    }));
    vi.resetModules();
    const { GET } = await import("../../../src/app/api/roles/[roleId]/options/route");

    const res = await GET(mockRequest(AUTH_HEADERS), {
      params: Promise.resolve({ roleId: "job-1" }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.savedSearches).toEqual([{ id: "search-1", name: "All open" }]);
    expect(body.owners).toEqual([]);
    expect(body.jobStatuses).toEqual([{ id: "status-1", name: "Active" }]);
  });
});
