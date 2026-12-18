import { MantineProvider } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { useLicenseInfo } from "@/ee/licence/queries/license-query";
import ActivateLicense from "./activate-license-modal";

vi.mock("@/ee/licence/queries/license-query", () => ({
  useLicenseInfo: vi.fn(),
  useActivateMutation: () => ({ isPending: false, mutateAsync: vi.fn() }),
  useRemoveLicenseMutation: () => ({ mutate: vi.fn() }),
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const expiredLicense = {
  id: "lic_1",
  customerName: "Acme",
  seatCount: 10,
  licenseType: "business",
  issuedAt: "2024-01-01T00:00:00.000Z",
  expiresAt: "2025-01-01T00:00:00.000Z",
  graceEndsAt: "2025-02-01T00:00:00.000Z",
  trial: false,
};

function renderForm() {
  const store = createStore();
  store.set(entitlementAtom, { tier: "free" } as any);
  return render(
    <Provider store={store}>
      <MantineProvider>
        <ActivateLicense />
      </MantineProvider>
    </Provider>,
  );
}

describe("ActivateLicense", () => {
  beforeEach(() => {
    vi.mocked(useLicenseInfo).mockReset();
    vi.stubGlobal(
      "matchMedia",
      vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      })),
    );
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("keeps Update and Remove for a stored expired key", () => {
    vi.mocked(useLicenseInfo).mockReturnValue({
      data: expiredLicense,
      isFetched: true,
    } as any);
    renderForm();
    expect(
      screen.getByRole("button", { name: "Update license" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Remove license" }),
    ).toBeTruthy();
  });

  it("offers Add license when no key is stored", () => {
    vi.mocked(useLicenseInfo).mockReturnValue({
      data: undefined,
      isFetched: true,
    } as any);
    renderForm();
    expect(
      screen.getByRole("button", { name: "Add license" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Remove license" }),
    ).toBeNull();
  });

  it("shows neither Add nor Update license before license info has loaded", () => {
    vi.mocked(useLicenseInfo).mockReturnValue({
      data: undefined,
      isFetched: false,
    } as any);
    renderForm();
    expect(screen.queryByRole("button", { name: "Add license" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Update license" })).toBeNull();
  });
});
