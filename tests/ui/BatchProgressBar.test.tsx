import { afterEach, describe, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { BatchProgressBar } from "../../src/components/BatchProgressBar";

afterEach(() => {
  cleanup();
});

describe("BatchProgressBar", () => {
  test("renders 70% complete with proportional succeeded/failed/pending segments", () => {
    render(<BatchProgressBar total={10} completed={7} failed={2} />);

    expect(screen.getByText("70%")).toBeInTheDocument();

    const succeeded = screen.getByTestId("segment-succeeded");
    const failedSegment = screen.getByTestId("segment-failed");
    const pending = screen.getByTestId("segment-pending");

    // 5 succeeded / 2 failed / 3 pending out of 10 total.
    expect(succeeded.style.width).toBe("50%");
    expect(failedSegment.style.width).toBe("20%");
    expect(pending.style.width).toBe("30%");
  });
});
