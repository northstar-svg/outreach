import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/actions/add-to-job", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const AUTH_HEADERS = {
  "X-Loxo-Api-Key": "good-key",
  "X-Loxo-Agency-Slug": "acme-staffing",
};

const CANDIDATE = { candidateId: "c1", name: "Jane Doe", email: "jane@x.com", phone: "555" };

describe("POST /api/actions/add-to-job", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
    vi.restoreAllMocks();
  });

  test("returns 400 when targetJobId or candidates is missing", async () => {
    const { POST } = await import("../../../src/app/api/actions/add-to-job/route");
    const res = await POST(mockRequest({ candidates: [CANDIDATE] }, AUTH_HEADERS));
    expect(res.status).toBe(400);

    const res2 = await POST(mockRequest({ targetJobId: "job-9", candidates: [] }, AUTH_HEADERS));
    expect(res2.status).toBe(400);
  });

  test("applies every candidate and reports succeeded/failed counts", async () => {
    const applyCandidateToJob = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("no email on file"));

    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({ applyCandidateToJob }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/add-to-job/route");

    const res = await POST(
      mockRequest(
        {
          targetJobId: "job-9",
          candidates: [
            { candidateId: "c1", name: "A", email: "a@x.com", phone: "1" },
            { candidateId: "c2", name: "B", email: "b@x.com", phone: "2" },
            { candidateId: "c3", name: "C", email: "c@x.com", phone: "3" },
          ],
        },
        AUTH_HEADERS
      )
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(3);
    expect(body.succeeded).toBe(2);
    expect(body.failed).toBe(1);
    expect(body.failures).toEqual([{ candidateId: "c3", error: "no email on file" }]);
    expect(applyCandidateToJob).toHaveBeenCalledWith("job-9", {
      name: "A",
      email: "a@x.com",
      phone: "1",
    });
  });

  test("never leaks a raw Loxo error body through a per-candidate failure message", async () => {
    vi.resetModules();
    const { LoxoApiError } = await import("../../../src/lib/loxo/client");
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        applyCandidateToJob: vi
          .fn()
          .mockRejectedValue(new LoxoApiError(500, "<html>internal stack trace detail</html>")),
      }),
    }));
    const { POST } = await import("../../../src/app/api/actions/add-to-job/route");

    const res = await POST(
      mockRequest({ targetJobId: "job-9", candidates: [CANDIDATE] }, AUTH_HEADERS)
    );

    const body = await res.json();
    expect(body.failures[0].error).not.toContain("internal stack trace detail");
    expect(body.failures[0].error).toContain("500");
  });
});
