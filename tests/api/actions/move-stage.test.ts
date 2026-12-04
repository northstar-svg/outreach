import { afterEach, describe, expect, test, vi } from "vitest";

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
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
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
});
