import { afterEach, describe, expect, test } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ActionPanel } from "../../src/components/ActionPanel";

afterEach(() => {
  cleanup();
});

const SAVED_SEARCHES = [{ id: "search-1", name: "All open candidates" }];
const CAMPAIGNS = [{ id: "camp-1", name: "Outreach" }];
const WORKFLOW_STAGES = [{ id: "stage-1", name: "Shortlisted" }];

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
});
