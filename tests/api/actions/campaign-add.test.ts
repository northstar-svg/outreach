import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/actions/campaign-add", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

describe("POST /api/actions/campaign-add", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("rejects batchSize 150 with 400 and the range-explaining message", async () => {
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");
    const res = await POST(
      mockRequest(
        { savedSearchId: "s1", campaignId: "camp-1", batchSize: 150 },
        { "X-Loxo-Api-Key": "good-key" }
      )
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/20-100|20 and 100|20 to 100/);
  });

  test("returns 400 when no X-Loxo-Api-Key header is present", async () => {
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");
    const res = await POST(mockRequest({ savedSearchId: "s1", campaignId: "camp-1" }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Connect your Loxo account first" });
  });

  test("defaults batchSize to CAMPAIGN_BATCH_DEFAULT and returns a succeeded/failed summary", async () => {
    const addCandidatesToCampaign = vi.fn().mockResolvedValue(undefined);
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getSavedSearchCandidates: vi.fn().mockResolvedValue([
          { id: "cand-1", name: "A", email: "", phone: "", currentStageId: "", currentStageEnteredAt: "" },
          { id: "cand-2", name: "B", email: "", phone: "", currentStageId: "", currentStageEnteredAt: "" },
        ]),
        addCandidatesToCampaign,
      }),
    }));
    vi.resetModules();
    const { CAMPAIGN_BATCH_DEFAULT } = await import("../../../src/lib/batching");
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");

    const res = await POST(
      mockRequest(
        { savedSearchId: "search-1", campaignId: "camp-1" },
        { "X-Loxo-Api-Key": "good-key" }
      )
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ total: 2, succeeded: 2, failed: 0, failures: [] });
    expect(addCandidatesToCampaign).toHaveBeenCalledTimes(1);
    expect(addCandidatesToCampaign).toHaveBeenCalledWith("camp-1", ["cand-1", "cand-2"]);
    expect(CAMPAIGN_BATCH_DEFAULT).toBe(50);
  });

  test("records every candidate in a failed batch as a failure with the batch's error", async () => {
    const addCandidatesToCampaign = vi.fn().mockRejectedValue(new Error("daily send limit reached"));
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getSavedSearchCandidates: vi.fn().mockResolvedValue([
          { id: "cand-1", name: "A", email: "", phone: "", currentStageId: "", currentStageEnteredAt: "" },
          { id: "cand-2", name: "B", email: "", phone: "", currentStageId: "", currentStageEnteredAt: "" },
        ]),
        addCandidatesToCampaign,
      }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");

    const res = await POST(
      mockRequest(
        { savedSearchId: "search-1", campaignId: "camp-1", batchSize: 50 },
        { "X-Loxo-Api-Key": "good-key" }
      )
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(2);
    expect(body.succeeded).toBe(0);
    expect(body.failed).toBe(2);
    expect(body.failures).toEqual([
      { candidateId: "cand-1", error: "daily send limit reached" },
      { candidateId: "cand-2", error: "daily send limit reached" },
    ]);
  });
});
