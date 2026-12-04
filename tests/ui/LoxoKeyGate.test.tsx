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
    vi.spyOn(loxoKeyStorage, "getLoxoAgencySlug").mockReturnValue(null);

    render(
      <LoxoKeyGate>
        <div data-testid="protected-content">Dashboard</div>
      </LoxoKeyGate>
    );

    expect(screen.queryByTestId("protected-content")).not.toBeInTheDocument();
    expect(screen.getByLabelText(/loxo api key/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/agency slug/i)).toBeInTheDocument();
  });

  test("submitting a key and agency slug saves them and then renders the children", () => {
    vi.spyOn(loxoKeyStorage, "getLoxoKey").mockReturnValue(null);
    vi.spyOn(loxoKeyStorage, "getLoxoAgencySlug").mockReturnValue(null);
    const saveSpy = vi
      .spyOn(loxoKeyStorage, "saveLoxoCredentials")
      .mockImplementation(() => {});

    render(
      <LoxoKeyGate>
        <div data-testid="protected-content">Dashboard</div>
      </LoxoKeyGate>
    );

    fireEvent.change(screen.getByLabelText(/loxo api key/i), {
      target: { value: "my-loxo-key" },
    });
    fireEvent.change(screen.getByLabelText(/agency slug/i), {
      target: { value: "acme-staffing" },
    });
    fireEvent.click(screen.getByRole("button", { name: /connect/i }));

    expect(saveSpy).toHaveBeenCalledWith("my-loxo-key", "acme-staffing");
    expect(screen.getByTestId("protected-content")).toBeInTheDocument();
  });

  test("submitting a blank key or agency slug shows an error and does not save", () => {
    vi.spyOn(loxoKeyStorage, "getLoxoKey").mockReturnValue(null);
    vi.spyOn(loxoKeyStorage, "getLoxoAgencySlug").mockReturnValue(null);
    const saveSpy = vi
      .spyOn(loxoKeyStorage, "saveLoxoCredentials")
      .mockImplementation(() => {});

    render(
      <LoxoKeyGate>
        <div data-testid="protected-content">Dashboard</div>
      </LoxoKeyGate>
    );

    fireEvent.change(screen.getByLabelText(/loxo api key/i), {
      target: { value: "   " },
    });
    fireEvent.change(screen.getByLabelText(/agency slug/i), {
      target: { value: "acme-staffing" },
    });
    fireEvent.click(screen.getByRole("button", { name: /connect/i }));

    expect(saveSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.queryByTestId("protected-content")).not.toBeInTheDocument();
  });

  test("with a stored key and slug already present, renders the children immediately with a change-key control", () => {
    vi.spyOn(loxoKeyStorage, "getLoxoKey").mockReturnValue("existing-key");
    vi.spyOn(loxoKeyStorage, "getLoxoAgencySlug").mockReturnValue("acme-staffing");

    render(
      <LoxoKeyGate>
        <div data-testid="protected-content">Dashboard</div>
      </LoxoKeyGate>
    );

    expect(screen.getByTestId("protected-content")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /change key/i })).toBeInTheDocument();
  });

  test("clicking change key clears storage and shows the form again", () => {
    vi.spyOn(loxoKeyStorage, "getLoxoKey").mockReturnValue("existing-key");
    vi.spyOn(loxoKeyStorage, "getLoxoAgencySlug").mockReturnValue("acme-staffing");
    const clearSpy = vi.spyOn(loxoKeyStorage, "clearLoxoKey").mockImplementation(() => {});

    render(
      <LoxoKeyGate>
        <div data-testid="protected-content">Dashboard</div>
      </LoxoKeyGate>
    );

    fireEvent.click(screen.getByRole("button", { name: /change key/i }));

    expect(clearSpy).toHaveBeenCalled();
    expect(screen.getByLabelText(/loxo api key/i)).toBeInTheDocument();
    expect(screen.queryByTestId("protected-content")).not.toBeInTheDocument();
  });
});
