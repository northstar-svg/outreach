import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/actions/move-stage", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const AUTH_HEADERS = {
  "X-Loxo-Api-Key": "good-key",
  "X-Loxo-Agency-Slug": "acme-staffing",
};

describe("POST /api/actions/move-stage", () => {
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
    vi.restoreAllMocks();
  });

  test("returns 400 when no credentials are present", async () => {
    const { POST } = await import("../../../src/app/api/actions/move-stage/route");
    const res = await POST(
      mockRequest({ jobId: "job-1", candidateIds: ["c1"], targetStageId: "stage-2" })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Connect your Loxo account first" });
  });

  test("returns 400 when candidateIds is missing or empty", async () => {
    const { POST } = await import("../../../src/app/api/actions/move-stage/route");
    const res = await POST(
      mockRequest({ jobId: "job-1", candidateIds: [], targetStageId: "stage-2" }, AUTH_HEADERS)
    );
    expect(res.status).toBe(400);
  });

  test("processes exactly the given batch, continuing past individual failures", async () => {
    const moveCandidateStage = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Loxo rejected this candidate"))
      .mockResolvedValueOnce(undefined);

    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({ moveCandidateStage }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/move-stage/route");

    const res = await POST(
      mockRequest(
        {
          jobId: "job-1",
          candidateIds: ["cand-1", "cand-2", "cand-3"],
          targetStageId: "stage-2",
        },
        AUTH_HEADERS
      )
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(3);
    expect(body.succeeded).toBe(2);
    expect(body.failed).toBe(1);
    expect(body.failures).toEqual([
      { candidateId: "cand-2", error: "Loxo rejected this candidate" },
    ]);
    expect(moveCandidateStage).toHaveBeenCalledTimes(3);
    expect(moveCandidateStage).toHaveBeenCalledWith("job-1", "cand-1", "stage-2");
  });

  test("never leaks Loxo's raw response body through a per-candidate failure message", async () => {
    // Reset the module registry first, then re-import LoxoApiError from
    // that same fresh registry, so the route's `error instanceof
    // LoxoApiError` check (via describeLoxoError) matches this instance —
    // client.ts is never mocked, only the factory is, so this stays the
    // same module instance route.ts will import too.
    vi.resetModules();
    const { LoxoApiError } = await import("../../../src/lib/loxo/client");
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        moveCandidateStage: vi
          .fn()
          .mockRejectedValue(new LoxoApiError(500, "<html>internal stack trace detail</html>")),
      }),
    }));
    const { POST } = await import("../../../src/app/api/actions/move-stage/route");

    const res = await POST(
      mockRequest(
        { jobId: "job-1", candidateIds: ["cand-1"], targetStageId: "stage-2" },
        AUTH_HEADERS
      )
    );

    const body = await res.json();
    expect(body.failures[0].error).not.toContain("internal stack trace detail");
    expect(body.failures[0].error).toContain("500");
  });
});
