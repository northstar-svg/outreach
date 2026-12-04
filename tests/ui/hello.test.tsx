import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

describe("component test wiring", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders a div and finds it by text under jsdom", () => {
    render(<div>hello</div>);

    expect(screen.getByText("hello")).toBeInTheDocument();
  });
});
