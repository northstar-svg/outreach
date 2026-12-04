import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ActionPanel } from "../../src/components/ActionPanel";
import * as loxoKeyStorage from "../../src/lib/client/loxoKeyStorage";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SAVED_SEARCHES = [{ id: "search-1", name: "All open candidates" }];
const CAMPAIGNS = [{ id: "camp-1", name: "Outreach" }];
const WORKFLOW_STAGES = [{ id: "stage-1", name: "Shortlisted" }];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("ActionPanel", () => {
  test("campaign_add with batch size 150 disables submit and shows the range message", () => {
    render(
      <ActionPanel
        jobId="job-1"
        savedSearches={SAVED_SEARCHES}
        campaigns={CAMPAIGNS}
        workflowStages={WORKFLOW_STAGES}
      />
    );

    fireEvent.change(screen.getByLabelText(/action/i), {
      target: { value: "campaign_add" },
    });
    fireEvent.change(screen.getByLabelText(/batch size/i), {
      target: { value: "150" },
    });

    expect(screen.getByRole("button", { name: /run/i })).toBeDisabled();
    expect(screen.getByText(/20-100|20 and 100|20 to 100/i)).toBeInTheDocument();
  });

  test("campaign_add with batch size 50 enables submit", () => {
    render(
      <ActionPanel
        jobId="job-1"
        savedSearches={SAVED_SEARCHES}
        campaigns={CAMPAIGNS}
        workflowStages={WORKFLOW_STAGES}
      />
    );

    fireEvent.change(screen.getByLabelText(/action/i), {
      target: { value: "campaign_add" },
    });
    fireEvent.change(screen.getByLabelText(/batch size/i), {
      target: { value: "50" },
    });

    expect(screen.getByRole("button", { name: /run/i })).toBeEnabled();
    expect(screen.queryByText(/20-100|20 and 100|20 to 100/i)).not.toBeInTheDocument();
  });

  test("move_stage defaults the batch size to 100 (STAGE_MOVE_BATCH_DEFAULT) and has no range cap", () => {
    render(
      <ActionPanel
        jobId="job-1"
        savedSearches={SAVED_SEARCHES}
        campaigns={CAMPAIGNS}
        workflowStages={WORKFLOW_STAGES}
      />
    );

    fireEvent.change(screen.getByLabelText(/action/i), {
      target: { value: "move_stage" },
    });

    expect(screen.getByLabelText(/batch size/i)).toHaveValue(100);
    expect(screen.getByRole("button", { name: /run/i })).toBeEnabled();
  });

  test("Run is disabled when there is no saved search to select from (empty options)", () => {
    render(
      <ActionPanel jobId="job-1" savedSearches={[]} campaigns={CAMPAIGNS} workflowStages={WORKFLOW_STAGES} />
    );

    expect(screen.getByRole("button", { name: /run/i })).toBeDisabled();
  });

  describe("running a batch action against a mocked backend", () => {
    beforeEach(() => {
      vi.spyOn(loxoKeyStorage, "getLoxoKey").mockReturnValue("test-key");
      vi.spyOn(loxoKeyStorage, "getLoxoAgencySlug").mockReturnValue("acme-staffing");
    });

    test("fetches the saved search's candidates, sends one batch per request, and shows incremental progress", async () => {
      const candidates = Array.from({ length: 5 }, (_, i) => ({
        id: `cand-${i}`,
        personId: `person-${i}`,
      }));
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/saved-searches/")) {
          return Promise.resolve(jsonResponse({ candidates }));
        }
        return Promise.resolve(
          jsonResponse({ total: 2, succeeded: 2, failed: 0, failures: [] })
        );
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
        />
      );

      fireEvent.change(screen.getByLabelText(/batch size/i), { target: { value: "2" } });
      fireEvent.click(screen.getByRole("button", { name: /run/i }));

      await waitFor(() => {
        const moveCalls = fetchMock.mock.calls.filter((c) =>
          String(c[0]).includes("/api/actions/move-stage")
        );
        expect(moveCalls).toHaveLength(3); // 5 candidates, batch size 2 -> [2,2,1]
      });

      for (const call of fetchMock.mock.calls) {
        if (String(call[0]).includes("/api/actions/move-stage")) {
          const body = JSON.parse((call[1] as RequestInit).body as string);
          expect(body.candidateIds.length).toBeLessThanOrEqual(2);
          expect(body.jobId).toBe("job-1");
        }
      }
    });

    test("shows the server's error message and does not crash on a non-OK, non-401 response", async () => {
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/saved-searches/")) {
          return Promise.resolve(jsonResponse({ error: "savedSearchId is required" }, 400));
        }
        return Promise.resolve(jsonResponse({}, 200));
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /run/i }));

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent("savedSearchId is required");
      });
    });

    test("shows a clear error instead of crashing when a response body isn't JSON", async () => {
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/saved-searches/")) {
          return Promise.resolve(jsonResponse({ candidates: [{ id: "c1", personId: "p1" }] }));
        }
        return Promise.resolve(new Response("<html>Internal Server Error</html>", { status: 500 }));
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
        />
      );

      fireEvent.click(screen.getByRole("button", { name: /run/i }));

      await waitFor(() => {
        expect(screen.getByTestId("failure-row")).toBeInTheDocument();
      });
    });
  });
});
