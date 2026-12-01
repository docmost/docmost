import type { ReactElement } from "react";
import { MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ILicenseInfo,
  LicenseReminder,
} from "@/ee/licence/types/license.types";
import { LicenseBar } from "./license-bar";

vi.mock("react-i18next", async () => {
  const { cloneElement } = await import("react");
  const interpolate = (key: string, values?: Record<string, unknown>) =>
    key.replace(/{{(\w+)}}/g, (_, name) => String(values?.[name] ?? ""));
  return {
    useTranslation: () => ({
      t: (key: string, options?: Record<string, string>) =>
        interpolate(key, options),
      i18n: { language: "en-US" },
    }),
    Trans: ({
      i18nKey,
      values,
      components,
    }: {
      i18nKey: string;
      values?: Record<string, unknown>;
      components: Record<string, ReactElement>;
    }) =>
      interpolate(i18nKey, values)
        .split(/(<\w+>[^<]*<\/\w+>)/)
        .map((part, index) => {
          const tag = part.match(/^<(\w+)>([^<]*)<\/\1>$/);
          return tag
            ? cloneElement(components[tag[1]], { key: index }, tag[2])
            : part;
        }),
  };
});

vi.mock("@/i18n.ts", () => ({ default: { language: "en-US" } }));

const enterpriseLicense: ILicenseInfo = {
  id: "lic_bar",
  customerName: "Acme",
  seatCount: 10,
  licenseType: "enterprise",
  issuedAt: new Date(2026, 0, 1),
  expiresAt: new Date(2027, 0, 12, 12),
  graceEndsAt: new Date(2027, 1, 11, 12),
  trial: false,
};

const businessTrial: ILicenseInfo = {
  ...enterpriseLicense,
  licenseType: "business",
  trial: true,
  expiresAt: new Date(2027, 0, 12, 12),
  graceEndsAt: new Date(2027, 0, 22, 12),
};

function renderBar(
  license: ILicenseInfo,
  reminder: LicenseReminder,
  onDismiss = vi.fn(),
) {
  return render(
    <MantineProvider>
      <MemoryRouter>
        <LicenseBar license={license} reminder={reminder} onDismiss={onDismiss} />
      </MemoryRouter>
    </MantineProvider>,
  );
}

beforeEach(() => {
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

describe("LicenseBar", () => {
  it("shows the grace message with the edition and both dates, without a close button", () => {
    renderBar(enterpriseLicense, {
      state: "grace",
      step: null,
      closable: false,
      daysLeft: null,
    });
    expect(
      screen.getByText(
        /Your license expired on 12 January, 2027\. Enterprise features become read-only on 11 February, 2027\./,
      ),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Dismiss license reminder" }),
    ).toBeNull();
    expect(
      screen
        .getByRole("link", { name: "Manage license" })
        .getAttribute("href"),
    ).toBe("/settings/license");
  });

  it("asks to upgrade or deactivate members when over the seat limit, without a close button", () => {
    const { container } = renderBar(
      { ...enterpriseLicense, licenseType: "starter", seatCount: 5, seatLimitExceeded: true },
      { state: "over-seat-limit", step: null, closable: false, daysLeft: null },
    );
    expect(container.textContent).toContain(
      "Your license is over its seat limit. Starter features are read-only until you upgrade or deactivate members.",
    );
    expect(
      screen.getByRole("link", { name: "upgrade" }).getAttribute("href"),
    ).toBe("/settings/license");
    expect(
      screen
        .getByRole("link", { name: "deactivate members" })
        .getAttribute("href"),
    ).toBe("/settings/members");
    expect(screen.queryByRole("link", { name: "Manage license" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Dismiss license reminder" }),
    ).toBeNull();
  });

  it("uses the trial wording once a trial has lapsed", () => {
    renderBar(businessTrial, {
      state: "lapsed",
      step: null,
      closable: false,
      daysLeft: null,
    });
    expect(
      screen.getByText(/Your trial has ended\. Business features are now read-only\./),
    ).toBeTruthy();
  });

  it("lets a closable step be dismissed", () => {
    const onDismiss = vi.fn();
    renderBar(
      enterpriseLicense,
      { state: "expiring", step: 45, closable: true, daysLeft: 40 },
      onDismiss,
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Dismiss license reminder" }),
    );
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it.each([
    [
      "closable paid step",
      enterpriseLicense,
      { state: "expiring", step: 45, closable: true, daysLeft: 40 },
      "Your license expires on 12 January, 2027. Renew it to keep Enterprise features.",
    ],
    [
      "closable trial step",
      businessTrial,
      { state: "expiring", step: 14, closable: true, daysLeft: 10 },
      "Your trial ends on 12 January, 2027. Buy a license to keep Business features.",
    ],
    [
      "last step count",
      enterpriseLicense,
      { state: "expiring", step: 7, closable: false, daysLeft: 5 },
      "Your license expires in 5 days",
    ],
    [
      "today",
      enterpriseLicense,
      { state: "expiring", step: 7, closable: false, daysLeft: 0 },
      "Your license expires today.",
    ],
  ])("shows the copy for the %s", (_name, license, reminder, copy) => {
    renderBar(license, reminder as LicenseReminder);
    expect(screen.getByText(copy, { exact: false })).toBeTruthy();
  });
});
