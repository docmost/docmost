import { addDays, addHours } from "date-fns";
import { afterEach, describe, expect, it } from "vitest";
import {
  dismissLicenseReminder,
  getEditionName,
  getLicenseReminder,
  isLicenseReminderDismissed,
} from "./license.utils";

const expiresAt = new Date(2027, 0, 12, 12, 0);
const paid = { expiresAt, graceEndsAt: addDays(expiresAt, 30), trial: false };
const trial = { expiresAt, graceEndsAt: addDays(expiresAt, 10), trial: true };
const daysBefore = (days: number) => addDays(new Date(2027, 0, 12, 9, 0), -days);

describe("getLicenseReminder", () => {
  it.each([
    [46, null],
    [45, { state: "expiring", step: 45, closable: true, daysLeft: 45 }],
    [31, { state: "expiring", step: 45, closable: true, daysLeft: 31 }],
    [30, { state: "expiring", step: 30, closable: true, daysLeft: 30 }],
    [8, { state: "expiring", step: 30, closable: true, daysLeft: 8 }],
    [7, { state: "expiring", step: 7, closable: false, daysLeft: 7 }],
    [0, { state: "expiring", step: 7, closable: false, daysLeft: 0 }],
  ])("paid license, %i days left", (days, expected) => {
    expect(getLicenseReminder(paid, daysBefore(days))).toEqual(expected);
  });

  it.each([
    [15, null],
    [14, { state: "expiring", step: 14, closable: true, daysLeft: 14 }],
    [8, { state: "expiring", step: 14, closable: true, daysLeft: 8 }],
    [7, { state: "expiring", step: 7, closable: true, daysLeft: 7 }],
    [4, { state: "expiring", step: 7, closable: true, daysLeft: 4 }],
    [3, { state: "expiring", step: 3, closable: false, daysLeft: 3 }],
  ])("trial, %i days left", (days, expected) => {
    expect(getLicenseReminder(trial, daysBefore(days))).toEqual(expected);
  });

  it("switches to the grace period at the exact expiry time", () => {
    expect(getLicenseReminder(paid, addHours(expiresAt, -1))?.state).toBe("expiring");
    expect(getLicenseReminder(paid, addHours(expiresAt, 1))).toEqual({
      state: "grace", step: null, closable: false, daysLeft: null,
    });
  });

  it("switches a trial to the grace period once it has ended", () => {
    expect(getLicenseReminder(trial, addHours(expiresAt, 1))).toEqual({
      state: "grace", step: null, closable: false, daysLeft: null,
    });
  });

  it.each([["paid", paid], ["trial", trial]])("is lapsed after the %s grace period", (_name, license) => {
    expect(getLicenseReminder(license, addHours(license.graceEndsAt, 1))).toEqual({
      state: "lapsed", step: null, closable: false, daysLeft: null,
    });
  });

  it("accepts ISO strings from the API", () => {
    const fromApi = { ...paid, expiresAt: expiresAt.toISOString(), graceEndsAt: paid.graceEndsAt.toISOString() };
    expect(getLicenseReminder(fromApi as any, daysBefore(30))?.step).toBe(30);
  });

  it("puts the seat limit warning ahead of every expiry state", () => {
    const over = { ...paid, seatLimitExceeded: true };
    const expected = { state: "over-seat-limit", step: null, closable: false, daysLeft: null };
    expect(getLicenseReminder(over, daysBefore(60))).toEqual(expected);
    expect(getLicenseReminder(over, daysBefore(3))).toEqual(expected);
    expect(getLicenseReminder(over, addDays(expiresAt, 1))).toEqual(expected);
  });
});

describe("closing a license reminder", () => {
  afterEach(() => localStorage.clear());
  const step45 = { state: "expiring", step: 45, closable: true, daysLeft: 40 } as const;
  const step30 = { state: "expiring", step: 30, closable: true, daysLeft: 20 } as const;
  const step7 = { state: "expiring", step: 7, closable: false, daysLeft: 5 } as const;

  it("hides a closed step until the next one", () => {
    dismissLicenseReminder("lic_1", 45);
    expect(isLicenseReminderDismissed("lic_1", step45)).toBe(true);
    expect(isLicenseReminderDismissed("lic_1", step30)).toBe(false);
  });

  it("ignores a stored close for a state that can't be closed", () => {
    dismissLicenseReminder("lic_1", 7);
    expect(isLicenseReminderDismissed("lic_1", step7)).toBe(false);
  });

  it("starts fresh for another license", () => {
    dismissLicenseReminder("lic_1", 45);
    expect(isLicenseReminderDismissed("lic_2", step45)).toBe(false);
  });
});

it.each([["starter", "Starter"], ["business", "Business"], ["enterprise", "Enterprise"]])("names the %s edition", (type, name) => {
  expect(getEditionName(type as any)).toBe(name);
});
