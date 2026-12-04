import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/actions/move-stage", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("POST /api/actions/move-stage", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("returns 400 when no X-Loxo-Api-Key header is present", async () => {
    const { POST } = await import("../../../src/app/api/actions/move-stage/route");
    const res = await POST(
      mockRequest({ jobId: "job-1", savedSearchId: "s1", targetStageId: "stage-2" })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Connect your Loxo account first" });
  });

  test("defaults batchSize to STAGE_MOVE_BATCH_DEFAULT and continues past individual failures", async () => {
    const moveCandidateStage = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("Loxo rejected this candidate"))
      .mockResolvedValueOnce(undefined);

    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getSavedSearchCandidates: vi.fn().mockResolvedValue([
          { id: "cand-1", name: "A", email: "", phone: "", currentStageId: "", currentStageEnteredAt: "" },
          { id: "cand-2", name: "B", email: "", phone: "", currentStageId: "", currentStageEnteredAt: "" },
          { id: "cand-3", name: "C", email: "", phone: "", currentStageId: "", currentStageEnteredAt: "" },
        ]),
        moveCandidateStage,
      }),
    }));
    vi.resetModules();
    const { STAGE_MOVE_BATCH_DEFAULT } = await import("../../../src/lib/batching");
    const { POST } = await import("../../../src/app/api/actions/move-stage/route");

    const res = await POST(
      mockRequest(
        { jobId: "job-1", savedSearchId: "search-1", targetStageId: "stage-2" },
        { "X-Loxo-Api-Key": "good-key" }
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
    // Sanity: the default batch size this task falls back to when the
    // caller omits batchSize.
    expect(STAGE_MOVE_BATCH_DEFAULT).toBe(100);
  });
});
