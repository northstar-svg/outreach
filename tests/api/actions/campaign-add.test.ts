import { afterEach, describe, expect, test, vi } from "vitest";

const FACTORY_PATH = "../../../src/lib/loxo/factory";

function mockRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/actions/campaign-add", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

const AUTH_HEADERS = {
  "X-Loxo-Api-Key": "good-key",
  "X-Loxo-Agency-Slug": "acme-staffing",
};

function personIds(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `person-${i}`);
}

describe("POST /api/actions/campaign-add", () => {
  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
  });

  test("rejects a batch of 150 people with 400 and the range-explaining message — the real guardrail, not just an internal chunk size", async () => {
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");
    const res = await POST(
      mockRequest(
        { campaignId: "camp-1", personIds: personIds(150) },
        AUTH_HEADERS
      )
    );
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toMatch(/20-100|20 and 100|20 to 100/);
  });

  test("rejects a batch of 10 people (below the minimum)", async () => {
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");
    const res = await POST(
      mockRequest({ campaignId: "camp-1", personIds: personIds(10) }, AUTH_HEADERS)
    );
    expect(res.status).toBe(400);
  });

  test("returns 400 when no credentials are present", async () => {
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");
    const res = await POST(mockRequest({ campaignId: "camp-1", personIds: personIds(50) }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Connect your Loxo account first" });
  });

  test("adds exactly the given batch and reports success", async () => {
    const addCandidatesToCampaign = vi.fn().mockResolvedValue(undefined);
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({ addCandidatesToCampaign }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");

    const batch = personIds(50);
    const res = await POST(
      mockRequest({ campaignId: "camp-1", personIds: batch }, AUTH_HEADERS)
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ total: 50, succeeded: 50, failed: 0, failures: [] });
    expect(addCandidatesToCampaign).toHaveBeenCalledTimes(1);
    expect(addCandidatesToCampaign).toHaveBeenCalledWith("camp-1", batch);
  });

  test("records every person in a failed batch as a failure with the batch's error", async () => {
    const addCandidatesToCampaign = vi.fn().mockRejectedValue(new Error("daily send limit reached"));
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({ addCandidatesToCampaign }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");

    const batch = personIds(20);
    const res = await POST(
      mockRequest({ campaignId: "camp-1", personIds: batch }, AUTH_HEADERS)
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(20);
    expect(body.succeeded).toBe(0);
    expect(body.failed).toBe(20);
    expect(body.failures.every((f: { error: string }) => f.error === "daily send limit reached")).toBe(
      true
    );
  });
});
