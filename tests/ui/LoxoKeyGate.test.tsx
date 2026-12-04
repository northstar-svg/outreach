import { afterEach, describe, expect, test, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import * as loxoKeyStorage from "../../src/lib/client/loxoKeyStorage";
import { LoxoKeyGate } from "../../src/components/LoxoKeyGate";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  loxoKeyStorage.clearLoxoKey();
});

describe("LoxoKeyGate", () => {
  test("with no stored key, renders a key-entry form and not the children", () => {
    vi.spyOn(loxoKeyStorage, "getLoxoKey").mockReturnValue(null);

    render(
      <LoxoKeyGate>
        <div data-testid="protected-content">Dashboard</div>
      </LoxoKeyGate>
    );

    expect(screen.queryByTestId("protected-content")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/loxo api key/i)).toBeInTheDocument();
  });

  test("submitting a key saves it and then renders the children", () => {
    vi.spyOn(loxoKeyStorage, "getLoxoKey").mockReturnValue(null);
    const saveSpy = vi.spyOn(loxoKeyStorage, "saveLoxoKey").mockImplementation(() => {});

    render(
      <LoxoKeyGate>
        <div data-testid="protected-content">Dashboard</div>
      </LoxoKeyGate>
    );

    fireEvent.change(screen.getByLabelText(/loxo api key/i), {
      target: { value: "my-loxo-key" },
    });
    fireEvent.click(screen.getByRole("button", { name: /connect/i }));

    expect(saveSpy).toHaveBeenCalledWith("my-loxo-key");
    expect(screen.getByTestId("protected-content")).toBeInTheDocument();
  });

  test("with a stored key already present, renders the children immediately", () => {
    vi.spyOn(loxoKeyStorage, "getLoxoKey").mockReturnValue("existing-key");

    render(
      <LoxoKeyGate>
        <div data-testid="protected-content">Dashboard</div>
      </LoxoKeyGate>
    );

    expect(screen.getByTestId("protected-content")).toBeInTheDocument();
  });
});
