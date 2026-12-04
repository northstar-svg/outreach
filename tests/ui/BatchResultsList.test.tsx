import { afterEach, describe, expect, test } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { BatchResultsList } from "../../src/components/BatchResultsList";

afterEach(() => {
  cleanup();
});

describe("BatchResultsList", () => {
  test("renders exactly one row per failure, showing identifier and error", () => {
    render(
      <BatchResultsList
        failures={[
          { candidateId: "cand-1", name: "Alice", error: "Loxo rejected this candidate" },
          { candidateId: "cand-2", error: "daily send limit reached" },
        ]}
      />
    );

    const rows = screen.getAllByTestId("failure-row");
    expect(rows).toHaveLength(2);

    expect(rows[0]).toHaveTextContent("Alice");
    expect(rows[0]).toHaveTextContent("Loxo rejected this candidate");

    expect(rows[1]).toHaveTextContent("cand-2");
    expect(rows[1]).toHaveTextContent("daily send limit reached");
  });
});
