import { describe, expect, it, vi } from "vitest";
import { LoxoApiError, LoxoAuthError, LoxoClient } from "../../../src/lib/loxo/client";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("LoxoClient#listOpenJobs", () => {
  it("requests jobs under the agency slug with a bearer auth header and parses nested status", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        results: [
          { id: 1, title: "Senior Engineer", status: { name: "Active" } },
          { id: 2, title: "Recruiter", status: { name: "Closed" } },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);
    const result = await client.listOpenJobs();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/jobs");
    expect((init as RequestInit).method).toBe("GET");
    const headers = new Headers((init as RequestInit).headers);
    expect(headers.get("Authorization")).toBe("Bearer test-api-key");
    // Confirmed live: without this header, Loxo's edge routes the request
    // to their marketing site's HTML 404 page instead of the real API
    // controller — the browser-facing bug this test reproduces.
    expect(headers.get("Accept")).toBe("application/json");

    expect(result).toEqual([
      { id: "1", title: "Senior Engineer", status: "Active" },
      { id: "2", title: "Recruiter", status: "Closed" },
    ]);
  });

  it("URL-encodes an agency slug containing special characters", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ results: [] }));
    const client = new LoxoClient("test-api-key", "acme & co", fetchMock);

    await client.listOpenJobs();

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme%20%26%20co/jobs");
  });
});

describe("LoxoClient#getJobCandidates", () => {
  it("parses the nested person/emails/phones/workflow_stage_id shape", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        candidates: [
          {
            id: 130884988,
            person: {
              id: 249762960,
              name: "Ada Lovelace",
              emails: [{ value: "ada@example.com" }],
              phones: [],
            },
            workflow_stage_id: 270732,
          },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);
    const result = await client.getJobCandidates("job-42");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/jobs/job-42/candidates");

    expect(result).toEqual([
      {
        id: "130884988",
        personId: "249762960",
        name: "Ada Lovelace",
        email: "ada@example.com",
        phone: "",
        currentStageId: "270732",
        ranking: "",
        listIds: [],
      },
    ]);
  });

  it("URL-encodes the job id in the path", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ candidates: [] }));
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    await client.getJobCandidates("job/42");

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://app.loxo.co/api/acme-staffing/jobs/job%2F42/candidates",
    );
  });

  it("parses a candidate's ranking and list memberships from the raw person record", () => {
    const raw = {
      candidates: [
        {
          id: 1,
          person: { id: 10, name: "A", custom_text_1: "B", list_ids: [728668, 900] },
        },
        { id: 2, person: { id: 11, name: "C" } }, // no ranking, no lists
      ],
    };
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(raw));
    const client = new LoxoClient("k", "acme-staffing", fetchMock);

    return client.getJobCandidates("job1").then((candidates) => {
      expect(candidates[0].ranking).toBe("B");
      expect(candidates[0].listIds).toEqual(["728668", "900"]);
      expect(candidates[1].ranking).toBe("");
      expect(candidates[1].listIds).toEqual([]);
    });
  });
});

describe("LoxoClient#listWorkflowStages", () => {
  // Confirmed live (Dec 9 2026 production incident): workflow_stages_index
  // is an agency-wide resource with no job scoping at all — calling it
  // with no workflow_id returns "the job pipeline workflow" (this
  // account's single shared pipeline, matching the existing
  // stageNameById-by-id lookup in /api/roles, which already assumed stage
  // IDs are shared across every job). The previous /jobs/{id}/workflow_stages
  // nesting was a real 404 on Loxo's API, not an edge-routing artifact.
  //
  // Production incident, round 2: the real REST response is a BARE ARRAY,
  // not the { result: [...] } envelope the MCP connector's output showed
  // for this same account/endpoint when used to confirm the shape above —
  // the connector evidently normalizes this differently than Loxo's raw
  // REST API does for a real personal-API-key request (logged
  // loxo_unexpected_shape bodyPreview confirmed the exact bare-array
  // shape). Both shapes are accepted below so a future account/connector
  // discrepancy degrades gracefully instead of crashing again.
  it("parses a bare array response (the real REST shape)", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse([
        { id: 270731, name: "Applied" },
        { id: 270732, name: "Longlist" },
      ]),
    );

    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);
    const result = await client.listWorkflowStages();

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/workflow_stages");
    expect(result).toEqual([
      { id: "270731", name: "Applied" },
      { id: "270732", name: "Longlist" },
    ]);
  });

  it("also parses a { result: [...] } wrapped response, in case an account/connector ever returns it", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ result: [{ id: 270731, name: "Applied" }] }),
    );
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.listWorkflowStages();

    expect(result).toEqual([{ id: "270731", name: "Applied" }]);
  });

  // An unrecognized shape (neither a bare array nor { result: [...] }) must
  // log enough to diagnose it and fail loudly with a typed error, never
  // crash the request with an unhandled TypeError — this is what actually
  // happened in production before this defensive check existed.
  it("logs the real response shape and throws a clear error for a genuinely unrecognized shape", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ unexpected: "shape" }));
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    await expect(client.listWorkflowStages()).rejects.toThrow(
      /unexpected response shape/i,
    );
    expect(consoleErrorSpy).toHaveBeenCalledWith(
      "loxo_unexpected_shape",
      expect.objectContaining({ endpoint: "/workflow_stages" }),
    );
    consoleErrorSpy.mockRestore();
  });
});

describe("LoxoClient#moveCandidateStage", () => {
  it("PUTs a workflow_stage_id body to the job-scoped candidate path", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);
    await client.moveCandidateStage("job-42", "cand-7", "stage-3");

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://app.loxo.co/api/acme-staffing/jobs/job-42/candidates/cand-7",
    );
    const requestInit = init as RequestInit;
    expect(requestInit.method).toBe("PUT");
    expect(JSON.parse(requestInit.body as string)).toEqual({
      workflow_stage_id: "stage-3",
    });
  });
});

describe("LoxoClient#listSavedSearches", () => {
  it("requests /person_lists and parses the { result: [...] } shape", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        result: [
          { id: 743914, name: "AI Engineer - Rivio" },
          { id: 743993, name: "AI/ML, Drawbridge" },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);
    const result = await client.listSavedSearches();

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/person_lists");
    expect(result).toEqual([
      { id: "743914", name: "AI Engineer - Rivio" },
      { id: "743993", name: "AI/ML, Drawbridge" },
    ]);
  });

  // Same defensive-shape handling as listWorkflowStages — see its Ruling.
  it("also parses a bare array response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse([{ id: 743914, name: "AI Engineer - Rivio" }]),
    );
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.listSavedSearches();

    expect(result).toEqual([{ id: "743914", name: "AI Engineer - Rivio" }]);
  });
});

describe("LoxoClient#getSavedSearchCandidates", () => {
  it("requests /person_lists/{id}/candidates and parses candidates", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        candidates: [
          {
            id: 9,
            person: { id: 99, name: "Grace Hopper", emails: [], phones: [{ value: "555-0199" }] },
          },
        ],
      }),
    );

    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);
    const result = await client.getSavedSearchCandidates("ss1");

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://app.loxo.co/api/acme-staffing/person_lists/ss1/candidates",
    );
    expect(result).toEqual([
      {
        id: "9",
        personId: "99",
        name: "Grace Hopper",
        email: "",
        phone: "555-0199",
        currentStageId: "",
        ranking: "",
        listIds: [],
      },
    ]);
  });
});

describe("LoxoClient#listCampaigns", () => {
  it("requests all campaigns when called with no job id", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ campaigns: [{ id: 1, name: "Q1 Outreach" }] }),
    );
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.listCampaigns();

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/campaigns");
    expect(result).toEqual([{ id: "1", name: "Q1 Outreach" }]);
  });

  it("filters by job_id when a job id is given", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ campaigns: [] }));
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    await client.listCampaigns("job-42");

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://app.loxo.co/api/acme-staffing/campaigns?job_id=job-42",
    );
  });
});

describe("LoxoClient#getCampaignRecipientPersonIds", () => {
  it("requests recipients and returns their person ids", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        campaign_recipients: [{ person_id: 111 }, { person_id: 222 }],
      }),
    );

    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);
    const result = await client.getCampaignRecipientPersonIds("camp1");

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://app.loxo.co/api/acme-staffing/campaigns/camp1/recipients",
    );
    expect(result).toEqual(["111", "222"]);
  });
});

describe("LoxoClient#getRespondedPersonIds", () => {
  it("returns an empty set without any request when given no person ids", async () => {
    const fetchMock = vi.fn();
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.getRespondedPersonIds([]);

    expect(result).toEqual(new Set());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("looks up the account's 'responded' activity type id, then queries person_events for it", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/activity_types")) {
        return Promise.resolve(
          jsonResponse({
            result: [
              { id: 2019874, key: "rejected" },
              { id: 2019852, key: "responded" },
            ],
          }),
        );
      }
      return Promise.resolve(
        jsonResponse({ result: [{ person_id: 111 }] }),
      );
    });

    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);
    const result = await client.getRespondedPersonIds(["111", "222"]);

    expect(result).toEqual(new Set(["111"]));
    const personEventsCall = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/person_events"),
    );
    expect(personEventsCall).toBeDefined();
    const queryParam = new URL(String(personEventsCall![0])).searchParams.get("query");
    expect(queryParam).toContain("activity_type_id:2019852");
    expect(queryParam).toContain("person_id:(111 OR 222)");
  });

  it("returns an empty set when the account has no 'responded' activity type", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ result: [] }));
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.getRespondedPersonIds(["111"]);

    expect(result).toEqual(new Set());
    expect(fetchMock).toHaveBeenCalledTimes(1); // only the activity_types lookup
  });

  it("looks up the 'responded' activity type only once across repeated calls on the same client", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/activity_types")) {
        return Promise.resolve(
          jsonResponse({ result: [{ id: 2019852, key: "responded" }] }),
        );
      }
      return Promise.resolve(jsonResponse({ result: [] }));
    });
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    await client.getRespondedPersonIds(["111"]);
    await client.getRespondedPersonIds(["222"]);

    const activityTypeCalls = fetchMock.mock.calls.filter((c) =>
      String(c[0]).includes("/activity_types"),
    );
    expect(activityTypeCalls).toHaveLength(1);
  });

  it("drops a non-numeric person id instead of interpolating it into the Lucene query", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/activity_types")) {
        return Promise.resolve(
          jsonResponse({ result: [{ id: 2019852, key: "responded" }] }),
        );
      }
      return Promise.resolve(jsonResponse({ result: [] }));
    });
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    await client.getRespondedPersonIds(["111", "222) OR (1:1"]);

    const personEventsCall = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/person_events"),
    );
    expect(personEventsCall).toBeDefined();
    const queryParam = new URL(String(personEventsCall![0])).searchParams.get("query");
    expect(queryParam).toContain("person_id:(111)");
    expect(queryParam).not.toContain("222) OR (1:1");
  });

  it("returns an empty set without a request when every person id is non-numeric", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/activity_types")) {
        return Promise.resolve(
          jsonResponse({ result: [{ id: 2019852, key: "responded" }] }),
        );
      }
      return Promise.resolve(jsonResponse({ result: [] }));
    });
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.getRespondedPersonIds(["not-a-number"]);

    expect(result).toEqual(new Set());
    const personEventsCall = fetchMock.mock.calls.find((c) =>
      String(c[0]).includes("/person_events"),
    );
    expect(personEventsCall).toBeUndefined();
  });
});

describe("LoxoClient#addCandidatesToCampaign", () => {
  it("POSTs person_ids (not candidate ids) to the campaign recipients path", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));

    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);
    await client.addCandidatesToCampaign("camp1", ["person-1", "person-2"]);

    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe(
      "https://app.loxo.co/api/acme-staffing/campaigns/camp1/recipients",
    );
    const requestInit = init as RequestInit;
    expect(requestInit.method).toBe("POST");
    expect(JSON.parse(requestInit.body as string)).toEqual({
      person_ids: ["person-1", "person-2"],
    });
  });
});

describe("LoxoClient#applyCandidateToJob", () => {
  it("POSTs name/email/phone to the job's apply endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const client = new LoxoClient("k", "acme-staffing", fetchMock);
    await client.applyCandidateToJob("job1", { name: "Jane Doe", email: "j@x.com", phone: "555" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/jobs/job1/apply");
    expect((init as RequestInit).method).toBe("POST");
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      name: "Jane Doe",
      email: "j@x.com",
      phone: "555",
    });
  });
});

describe("LoxoClient#addPersonToList", () => {
  it("POSTs person_id to the list's items endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    const client = new LoxoClient("k", "acme-staffing", fetchMock);
    await client.addPersonToList("person1", "list1");
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/person_list_items");
    expect(JSON.parse((init as RequestInit).body as string)).toEqual({
      person_id: "person1",
      person_list_item: { person_list_id: "list1" },
    });
  });
});

describe("LoxoClient#removePersonFromList", () => {
  it("looks up the membership id for the target list, then deletes it", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/person_list_items?person_id=")) {
        return Promise.resolve(
          jsonResponse({ result: [{ id: 555, person_list_id: 999 }, { id: 556, person_list_id: 111 }] })
        );
      }
      return Promise.resolve(new Response(null, { status: 204 }));
    });
    const client = new LoxoClient("k", "acme-staffing", fetchMock);
    await client.removePersonFromList("person1", "111");
    const deleteCall = fetchMock.mock.calls.find((c) => (c[1] as RequestInit)?.method === "DELETE");
    expect(deleteCall).toBeDefined();
    expect(String(deleteCall![0])).toContain("/person_list_items/556");
  });

  it("throws a clear error when the person isn't a member of that list", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ result: [] }));
    const client = new LoxoClient("k", "acme-staffing", fetchMock);
    await expect(client.removePersonFromList("person1", "111")).rejects.toThrow(
      "not a member of that list"
    );
  });
});

describe("LoxoClient#searchCandidates", () => {
  it("builds the structured query params for searchCandidates", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ candidates: [] }));
    const client = new LoxoClient("k", "acme-staffing", fetchMock);
    await client.searchCandidates({
      ownerIds: ["1", "2"],
      jobStatusIds: ["5"],
      workflowStageIds: ["9"],
      excludeRejected: true,
    });
    const url = new URL(String(fetchMock.mock.calls[0][0]));
    expect(url.searchParams.getAll("person_owned_by_ids[]")).toEqual(["1", "2"]);
    expect(url.searchParams.getAll("job_status_ids[]")).toEqual(["5"]);
    expect(url.searchParams.getAll("workflow_stage_ids[]")).toEqual(["9"]);
    expect(url.searchParams.get("exclude_rejected")).toBe("true");
  });
});

describe("LoxoClient#listUsers", () => {
  it("requests /users and parses the { result: [...] } shape", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ result: [{ id: 1, name: "Jamie Lee" }] }),
    );
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.listUsers();

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/users");
    expect(result).toEqual([{ id: "1", name: "Jamie Lee" }]);
  });

  // Same defensive-shape handling as listWorkflowStages — see its Ruling.
  it("also parses a bare array response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([{ id: 1, name: "Jamie Lee" }]));
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.listUsers();

    expect(result).toEqual([{ id: "1", name: "Jamie Lee" }]);
  });
});

describe("LoxoClient#listJobStatuses", () => {
  it("requests /job_statuses and parses the { result: [...] } shape", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({ result: [{ id: 5, name: "Active" }] }),
    );
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.listJobStatuses();

    const [url] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://app.loxo.co/api/acme-staffing/job_statuses");
    expect(result).toEqual([{ id: "5", name: "Active" }]);
  });

  // Same defensive-shape handling as listWorkflowStages — see its Ruling.
  it("also parses a bare array response", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([{ id: 5, name: "Active" }]));
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    const result = await client.listJobStatuses();

    expect(result).toEqual([{ id: "5", name: "Active" }]);
  });
});

describe("LoxoClient error handling", () => {
  it("throws LoxoAuthError when the response status is 401", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("unauthorized", { status: 401 }));
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    await expect(client.listOpenJobs()).rejects.toBeInstanceOf(LoxoAuthError);
  });

  it("throws LoxoAuthError when the response status is 403", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("forbidden", { status: 403 }));
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    await expect(client.listOpenJobs()).rejects.toBeInstanceOf(LoxoAuthError);
  });

  it("throws LoxoApiError carrying status and body for other non-2xx statuses", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("internal server error", { status: 500 }),
    );
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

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

  it("carries the exact request URL that failed, so logs can identify the broken endpoint", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response("not found", { status: 404 }));
    const client = new LoxoClient("test-api-key", "acme-staffing", fetchMock);

    let caught: unknown;
    try {
      await client.listWorkflowStages();
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(LoxoApiError);
    expect((caught as LoxoApiError).url).toBe(
      "https://app.loxo.co/api/acme-staffing/workflow_stages",
    );
  });
});
