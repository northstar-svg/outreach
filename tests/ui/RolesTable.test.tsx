import { afterEach, describe, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { RolesTable } from "../../src/components/RolesTable";

afterEach(() => {
  cleanup();
});

const ROLES = [
  { roleId: "job-1", title: "Low Reply Role", replyRate: 15, stageCounts: {} },
  { roleId: "job-2", title: "Mid Reply Role", replyRate: 30, stageCounts: {} },
  { roleId: "job-3", title: "High Reply Role", replyRate: 50, stageCounts: {} },
];

describe("RolesTable", () => {
  test("renders each row's reply-rate cell with the color class from replyRateColor", () => {
    render(<RolesTable roles={ROLES} />);

    expect(screen.getByTestId("reply-rate-job-1")).toHaveClass("reply-rate-red");
    expect(screen.getByTestId("reply-rate-job-2")).toHaveClass("reply-rate-yellow");
    expect(screen.getByTestId("reply-rate-job-3")).toHaveClass("reply-rate-green");
  });
});
