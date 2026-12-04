import { describe, expect, it, vi } from "vitest";
import { LoxoApiError, LoxoAuthError, LoxoClient } from "../../../src/lib/loxo/client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("LoxoClient#listOpenJobs", () => {
  it("requests open jobs with a bearer auth header and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        jobs: [
          { id: "1", title: "Senior Engineer", status: "open" },
          { id: "2", title: "Recruiter", status: "open" },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", fetchMock);
    const result = await client.listOpenJobs();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/jobs");
    expect((init as RequestInit).method).toBe("GET");
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");

    expect(result).toEqual([
      { id: "1", title: "Senior Engineer", status: "open" },
      { id: "2", title: "Recruiter", status: "open" },
    ]);
  });
});

describe("LoxoClient#getJobCandidates", () => {
  it("requests candidates for a job with a bearer auth header and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        candidates: [
          {
            id: "c1",
            name: "Ada Lovelace",
            email: "ada@example.com",
            phone: "555-0100",
            currentStageId: "s1",
            currentStageEnteredAt: "2026-01-01T00:00:00Z",
          },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", fetchMock);
    const result = await client.getJobCandidates("job-42");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/jobs/job-42/candidates");
    expect((init as RequestInit).method).toBe("GET");
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");

    expect(result).toEqual([
      {
        id: "c1",
        name: "Ada Lovelace",
        email: "ada@example.com",
        phone: "555-0100",
        currentStageId: "s1",
        currentStageEnteredAt: "2026-01-01T00:00:00Z",
      },
    ]);
  });
});

describe("LoxoClient#listWorkflowStages", () => {
  it("requests workflow stages for a job with a bearer auth header and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        workflow_stages: [
          { id: "s1", name: "Sourced" },
          { id: "s2", name: "Interviewing" },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", fetchMock);
    const result = await client.listWorkflowStages("job-42");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/jobs/job-42/workflow_stages");
    expect((init as RequestInit).method).toBe("GET");
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");

    expect(result).toEqual([
      { id: "s1", name: "Sourced" },
      { id: "s2", name: "Interviewing" },
    ]);
  });
});

describe("LoxoClient#moveCandidateStage", () => {
  it("sends a request moving a candidate to a new workflow stage", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    const client = new LoxoClient("test-api-key", fetchMock);
    await client.moveCandidateStage("job-42", "cand-7", "stage-3");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/jobs/job-42/candidates/cand-7");
    const requestInit = init as RequestInit;
    expect(requestInit.method).toBe("PUT");
    const headers = new Headers(requestInit.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");
    expect(JSON.parse(requestInit.body as string)).toEqual({
      workflow_stage_id: "stage-3",
    });
  });
});

describe("LoxoClient#listSavedSearches", () => {
  it("requests saved searches with a bearer auth header and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        saved_searches: [
          { id: "ss1", name: "West Coast Engineers" },
          { id: "ss2", name: "Finance Leaders" },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", fetchMock);
    const result = await client.listSavedSearches();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/saved_searches");
    expect((init as RequestInit).method).toBe("GET");
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");

    expect(result).toEqual([
      { id: "ss1", name: "West Coast Engineers" },
      { id: "ss2", name: "Finance Leaders" },
    ]);
  });
});

describe("LoxoClient#getSavedSearchCandidates", () => {
  it("requests candidates for a saved search with a bearer auth header and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        candidates: [
          {
            id: "c9",
            name: "Grace Hopper",
            email: "grace@example.com",
            phone: "555-0199",
            currentStageId: "s4",
            currentStageEnteredAt: "2026-02-01T00:00:00Z",
          },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", fetchMock);
    const result = await client.getSavedSearchCandidates("ss1");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/saved_searches/ss1/candidates");
    expect((init as RequestInit).method).toBe("GET");
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");

    expect(result).toEqual([
      {
        id: "c9",
        name: "Grace Hopper",
        email: "grace@example.com",
        phone: "555-0199",
        currentStageId: "s4",
        currentStageEnteredAt: "2026-02-01T00:00:00Z",
      },
    ]);
  });
});

describe("LoxoClient#listCampaigns", () => {
  it("requests campaigns with a bearer auth header and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        campaigns: [
          { id: "camp1", name: "Q1 Outreach" },
          { id: "camp2", name: "Q2 Outreach" },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", fetchMock);
    const result = await client.listCampaigns();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/campaigns");
    expect((init as RequestInit).method).toBe("GET");
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");

    expect(result).toEqual([
      { id: "camp1", name: "Q1 Outreach" },
      { id: "camp2", name: "Q2 Outreach" },
    ]);
  });
});

describe("LoxoClient#getCampaignRecipients", () => {
  it("requests recipients for a campaign with a bearer auth header and parses the response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        recipients: [
          { candidateId: "c1", sentAt: "2026-01-01T00:00:00Z", repliedAt: null },
          {
            candidateId: "c2",
            sentAt: "2026-01-02T00:00:00Z",
            repliedAt: "2026-01-03T00:00:00Z",
          },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", fetchMock);
    const result = await client.getCampaignRecipients("camp1");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/campaigns/camp1/recipients");
    expect((init as RequestInit).method).toBe("GET");
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");

    expect(result).toEqual([
      { candidateId: "c1", sentAt: "2026-01-01T00:00:00Z", repliedAt: null },
      { candidateId: "c2", sentAt: "2026-01-02T00:00:00Z", repliedAt: "2026-01-03T00:00:00Z" },
    ]);
  });
});

describe("LoxoClient#addCandidatesToCampaign", () => {
  it("sends a request adding candidates to a campaign", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    const client = new LoxoClient("test-api-key", fetchMock);
    await client.addCandidatesToCampaign("camp1", ["c1", "c2"]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/campaigns/camp1/recipients");
    const requestInit = init as RequestInit;
    expect(requestInit.method).toBe("POST");
    const headers = new Headers(requestInit.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");
    expect(JSON.parse(requestInit.body as string)).toEqual({
      candidate_ids: ["c1", "c2"],
    });
  });
});

describe("LoxoClient error handling", () => {
  it("throws LoxoAuthError when the response status is 401", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("unauthorized", { status: 401 }));
    const client = new LoxoClient("test-api-key", fetchMock);

    await expect(client.listOpenJobs()).rejects.toBeInstanceOf(LoxoAuthError);
  });

  it("throws LoxoAuthError when the response status is 403", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 }));
    const client = new LoxoClient("test-api-key", fetchMock);

    await expect(client.listOpenJobs()).rejects.toBeInstanceOf(LoxoAuthError);
  });

  it("throws LoxoApiError carrying status and body for other non-2xx statuses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("internal server error", { status: 500 }),
    );
    const client = new LoxoClient("test-api-key", fetchMock);

    let caught: unknown;
    try {
      await client.listOpenJobs();
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(LoxoApiError);
    expect(caught).not.toBeInstanceOf(LoxoAuthError);
    const apiError = caught as LoxoApiError;
    expect(apiError.status).toBe(500);
    expect(apiError.body).toBe("internal server error");
  });
});
