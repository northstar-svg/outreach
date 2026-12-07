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
const OWNERS = [{ id: "owner-1", name: "Alex" }];
const JOB_STATUSES = [{ id: "status-1", name: "Active" }];
const JOBS = [{ id: "job-2", name: "Other role" }];

function candidate(overrides: Partial<{
  id: string;
  personId: string;
  name: string;
  email: string;
  phone: string;
  currentStageId: string;
  ranking: string;
  listIds: string[];
}> = {}) {
  return {
    id: "cand-1",
    personId: "person-1",
    name: "Jane Doe",
    email: "jane@x.com",
    phone: "555",
    currentStageId: "",
    ranking: "",
    listIds: [],
    ...overrides,
  };
}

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

    test("shows the email-missing warning and count when add_to_job is selected", async () => {
      const candidates = [
        candidate({ id: "c1", personId: "p1", email: "a@x.com" }),
        candidate({ id: "c2", personId: "p2", email: "" }),
        candidate({ id: "c3", personId: "p3", email: "c@x.com" }),
      ];
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/saved-searches/")) {
          return Promise.resolve(jsonResponse({ candidates }));
        }
        return Promise.resolve(jsonResponse({ total: 0, succeeded: 0, failed: 0, failures: [] }));
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
          owners={OWNERS}
          jobStatuses={JOB_STATUSES}
          jobs={JOBS}
        />
      );

      fireEvent.change(screen.getByLabelText(/action/i), { target: { value: "add_to_job" } });

      await waitFor(() => {
        expect(screen.getByText(/1 of 3.*no email|without an email/i)).toBeInTheDocument();
      });
    });

    test("sorts candidates by rank tier before applying the batch-size cut", async () => {
      const candidates = [
        candidate({ id: "c1", personId: "p1", ranking: "C" }),
        candidate({ id: "c2", personId: "p2", ranking: "A+" }),
        candidate({ id: "c3", personId: "p3", ranking: "B" }),
      ];
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/saved-searches/")) {
          return Promise.resolve(jsonResponse({ candidates }));
        }
        return Promise.resolve(jsonResponse({ total: 1, succeeded: 1, failed: 0, failures: [] }));
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
          owners={OWNERS}
          jobStatuses={JOB_STATUSES}
          jobs={JOBS}
        />
      );

      fireEvent.change(screen.getByLabelText(/action/i), { target: { value: "move_stage" } });
      fireEvent.change(screen.getByLabelText(/batch size/i), { target: { value: "1" } });
      fireEvent.click(screen.getByRole("button", { name: /run/i }));

      await waitFor(() => {
        const moveCalls = fetchMock.mock.calls.filter((c) =>
          String(c[0]).includes("/api/actions/move-stage")
        );
        expect(moveCalls.length).toBeGreaterThan(0);
      });

      const firstMoveCall = fetchMock.mock.calls.find((c) =>
        String(c[0]).includes("/api/actions/move-stage")
      )!;
      const body = JSON.parse((firstMoveCall[1] as RequestInit).body as string);
      expect(body.candidateIds).toEqual(["c2"]); // A+ ranked candidate goes first
    });

    test("add-to-list and remove-from-list are selectable action types and post to the right routes", async () => {
      const candidates = [candidate({ id: "c1", personId: "p1" })];
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/saved-searches/")) {
          return Promise.resolve(jsonResponse({ candidates }));
        }
        return Promise.resolve(jsonResponse({ total: 1, succeeded: 1, failed: 0, failures: [] }));
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
          owners={OWNERS}
          jobStatuses={JOB_STATUSES}
          jobs={JOBS}
        />
      );

      fireEvent.change(screen.getByLabelText(/action/i), { target: { value: "add_to_list" } });
      fireEvent.click(screen.getByRole("button", { name: /run/i }));

      await waitFor(() => {
        expect(
          fetchMock.mock.calls.some((c) => String(c[0]).includes("/api/actions/add-to-list"))
        ).toBe(true);
      });

      fireEvent.change(screen.getByLabelText(/action/i), { target: { value: "remove_from_list" } });
      fireEvent.click(screen.getByRole("button", { name: /run/i }));

      await waitFor(() => {
        expect(
          fetchMock.mock.calls.some((c) =>
            String(c[0]).includes("/api/actions/remove-from-list")
          )
        ).toBe(true);
      });
    });

    test("switching the candidate source to filtered search calls /api/candidates/search with the chosen filters", async () => {
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/candidates/search")) {
          return Promise.resolve(jsonResponse({ candidates: [] }));
        }
        return Promise.resolve(jsonResponse({ candidates: [] }));
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
          owners={OWNERS}
          jobStatuses={JOB_STATUSES}
          jobs={JOBS}
        />
      );

      fireEvent.change(screen.getByLabelText(/action/i), { target: { value: "campaign_add" } });
      fireEvent.change(screen.getByLabelText(/candidate source/i), {
        target: { value: "filtered_search" },
      });
      fireEvent.change(screen.getByLabelText(/owner/i), { target: { value: "owner-1" } });
      fireEvent.click(screen.getByLabelText(/exclude rejected/i));

      await waitFor(() => {
        const searchCalls = fetchMock.mock.calls.filter((c) =>
          String(c[0]).includes("/api/candidates/search")
        );
        expect(searchCalls.length).toBeGreaterThan(0);
        const url = String(searchCalls[searchCalls.length - 1][0]);
        expect(url).toContain("ownerIds=owner-1");
        expect(url).toContain("excludeRejected=true");
      });
    });

    test("add-to-list targets a different list than the one candidates are sourced from", async () => {
      const searches = [
        { id: "search-1", name: "Source search" },
        { id: "search-2", name: "Target list" },
      ];
      const candidates = [candidate({ id: "c1", personId: "p1" })];
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/saved-searches/search-1/")) {
          return Promise.resolve(jsonResponse({ candidates }));
        }
        if (String(url).includes("/api/saved-searches/")) {
          return Promise.resolve(jsonResponse({ candidates: [] }));
        }
        return Promise.resolve(jsonResponse({ total: 1, succeeded: 1, failed: 0, failures: [] }));
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={searches}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
          owners={OWNERS}
          jobStatuses={JOB_STATUSES}
          jobs={JOBS}
        />
      );

      fireEvent.change(screen.getByLabelText(/action/i), { target: { value: "add_to_list" } });
      fireEvent.change(screen.getByLabelText(/^saved search/i), {
        target: { value: "search-1" },
      });
      fireEvent.change(screen.getByLabelText(/target list/i), {
        target: { value: "search-2" },
      });
      fireEvent.click(screen.getByRole("button", { name: /run/i }));

      await waitFor(() => {
        const addCall = fetchMock.mock.calls.find((c) =>
          String(c[0]).includes("/api/actions/add-to-list")
        );
        expect(addCall).toBeDefined();
        const body = JSON.parse((addCall![1] as RequestInit).body as string);
        expect(body.listId).toBe("search-2");
        expect(body.personIds).toEqual(["p1"]);
      });
    });

    test("add_to_job reports candidates with no email as a separate failure reason and doesn't send an empty batch", async () => {
      const candidates = [
        candidate({ id: "c1", personId: "p1", email: "a@x.com" }),
        candidate({ id: "c2", personId: "p2", email: "" }),
      ];
      const fetchMock = vi.fn().mockImplementation((url: string) => {
        if (String(url).includes("/api/saved-searches/")) {
          return Promise.resolve(jsonResponse({ candidates }));
        }
        return Promise.resolve(jsonResponse({ total: 1, succeeded: 1, failed: 0, failures: [] }));
      });
      vi.stubGlobal("fetch", fetchMock);

      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
          owners={OWNERS}
          jobStatuses={JOB_STATUSES}
          jobs={JOBS}
        />
      );

      fireEvent.change(screen.getByLabelText(/action/i), { target: { value: "add_to_job" } });
      fireEvent.click(screen.getByRole("button", { name: /run/i }));

      await waitFor(() => {
        const addToJobCall = fetchMock.mock.calls.find((c) =>
          String(c[0]).includes("/api/actions/add-to-job")
        );
        expect(addToJobCall).toBeDefined();
        const body = JSON.parse((addToJobCall![1] as RequestInit).body as string);
        expect(body.candidates).toHaveLength(1);
        expect(body.candidates[0].candidateId).toBe("c1");
      });

      // Totals must account for the skipped no-email candidate too (total 2,
      // not 1), and it must show up as its own failure row with a clear
      // reason rather than vanishing from the count.
      await waitFor(() => {
        expect(screen.getByText(/1 succeeded, 1 failed, 0 pending/)).toBeInTheDocument();
        expect(screen.getByTestId("failure-row")).toHaveTextContent("No email on file");
      });
    });

    test("move_stage does not offer a filtered-search candidate source (it's scoped to the current job's pipeline)", () => {
      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
          owners={OWNERS}
          jobStatuses={JOB_STATUSES}
          jobs={JOBS}
        />
      );

      fireEvent.change(screen.getByLabelText(/action/i), { target: { value: "move_stage" } });

      expect(screen.queryByLabelText(/candidate source/i)).not.toBeInTheDocument();
    });

    test("filtered-search filters start unselected (Any), not pinned to the first option", () => {
      render(
        <ActionPanel
          jobId="job-1"
          savedSearches={SAVED_SEARCHES}
          campaigns={CAMPAIGNS}
          workflowStages={WORKFLOW_STAGES}
          owners={OWNERS}
          jobStatuses={JOB_STATUSES}
          jobs={JOBS}
        />
      );

      fireEvent.change(screen.getByLabelText(/action/i), { target: { value: "campaign_add" } });
      fireEvent.change(screen.getByLabelText(/candidate source/i), {
        target: { value: "filtered_search" },
      });

      expect(screen.getByLabelText(/owner/i)).toHaveValue("");
      expect(screen.getByLabelText(/job status/i)).toHaveValue("");
      expect(screen.getByLabelText(/workflow stage/i)).toHaveValue("");
    });
  });
});
