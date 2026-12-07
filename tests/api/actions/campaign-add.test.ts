import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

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
  beforeEach(() => {
    vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.resetModules();
    vi.doUnmock(FACTORY_PATH);
    vi.restoreAllMocks();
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
      createLoxoClient: () => ({
        getCampaignRecipientPersonIds: vi.fn().mockResolvedValue([]),
        addCandidatesToCampaign,
      }),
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

  test("skips candidates already enrolled in the campaign instead of re-adding them (avoids a duplicate campaign send)", async () => {
    const addCandidatesToCampaign = vi.fn().mockResolvedValue(undefined);
    const batch = personIds(25); // person-0 .. person-24
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getCampaignRecipientPersonIds: vi.fn().mockResolvedValue(["person-0", "person-1"]),
        addCandidatesToCampaign,
      }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");

    const res = await POST(mockRequest({ campaignId: "camp-1", personIds: batch }, AUTH_HEADERS));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.total).toBe(25);
    expect(body.succeeded).toBe(25); // already-enrolled still count as "done", not failed
    expect(body.failed).toBe(0);
    expect(addCandidatesToCampaign).toHaveBeenCalledTimes(1);
    const [, sentIds] = addCandidatesToCampaign.mock.calls[0];
    expect(sentIds).toEqual(batch.slice(2)); // person-0/person-1 excluded
  });

  test("does not call addCandidatesToCampaign at all when every person in the batch is already enrolled", async () => {
    const addCandidatesToCampaign = vi.fn();
    const batch = personIds(20);
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getCampaignRecipientPersonIds: vi.fn().mockResolvedValue(batch),
        addCandidatesToCampaign,
      }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");

    const res = await POST(mockRequest({ campaignId: "camp-1", personIds: batch }, AUTH_HEADERS));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ total: 20, succeeded: 20, failed: 0, failures: [] });
    expect(addCandidatesToCampaign).not.toHaveBeenCalled();
  });

  test("records every person in a failed batch as a failure with the batch's error", async () => {
    const addCandidatesToCampaign = vi.fn().mockRejectedValue(new Error("daily send limit reached"));
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getCampaignRecipientPersonIds: vi.fn().mockResolvedValue([]),
        addCandidatesToCampaign,
      }),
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

  test("never leaks Loxo's raw response body through a per-person failure message", async () => {
    // Reset the module registry first, then re-import LoxoApiError from
    // that same fresh registry, so the route's `error instanceof
    // LoxoApiError` check (via describeLoxoError) matches this instance —
    // client.ts is never mocked, only the factory is, so this stays the
    // same module instance route.ts will import too.
    vi.resetModules();
    const { LoxoApiError } = await import("../../../src/lib/loxo/client");
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getCampaignRecipientPersonIds: vi.fn().mockResolvedValue([]),
        addCandidatesToCampaign: vi
          .fn()
          .mockRejectedValue(new LoxoApiError(500, "<html>internal stack trace detail</html>")),
      }),
    }));
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");

    const batch = personIds(20);
    const res = await POST(mockRequest({ campaignId: "camp-1", personIds: batch }, AUTH_HEADERS));

    const body = await res.json();
    expect(body.failures[0].error).not.toContain("internal stack trace detail");
    expect(body.failures[0].error).toContain("500");
  });

  test("logs a server-side record of the batch outcome (only record once the response is lost)", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.doMock(FACTORY_PATH, () => ({
      createLoxoClient: () => ({
        getCampaignRecipientPersonIds: vi.fn().mockResolvedValue([]),
        addCandidatesToCampaign: vi.fn().mockResolvedValue(undefined),
      }),
    }));
    vi.resetModules();
    const { POST } = await import("../../../src/app/api/actions/campaign-add/route");

    const batch = personIds(20);
    await POST(mockRequest({ campaignId: "camp-1", personIds: batch }, AUTH_HEADERS));

    expect(logSpy).toHaveBeenCalledWith(
      "campaign_add_batch",
      expect.objectContaining({ campaignId: "camp-1", total: 20, succeeded: 20, failed: 0 })
    );
  });
});
