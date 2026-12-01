import {
  ILicenseInfo,
  LicenseReminder,
  LicenseType,
} from "@/ee/licence/types/license.types.ts";
import {
  LICENSE_REMINDER_KEY_PREFIX,
  PAID_REMINDER_STEPS,
  TRIAL_REMINDER_STEPS,
} from "@/ee/licence/license.constants.ts";
import { differenceInCalendarDays, isAfter } from "date-fns";

export function isLicenseExpired(license: ILicenseInfo): boolean {
  return isAfter(new Date(), license.expiresAt);
}

export function getLicenseReminder(
  license: Pick<
    ILicenseInfo,
    "expiresAt" | "graceEndsAt" | "trial" | "seatLimitExceeded"
  >,
  now = new Date(),
): LicenseReminder | null {
  if (license.seatLimitExceeded) {
    return {
      state: "over-seat-limit",
      step: null,
      closable: false,
      daysLeft: null,
    };
  }

  const expiresAt = new Date(license.expiresAt);
  const graceEndsAt = new Date(license.graceEndsAt);

  if (isAfter(now, graceEndsAt)) {
    return { state: "lapsed", step: null, closable: false, daysLeft: null };
  }
  if (isAfter(now, expiresAt)) {
    return { state: "grace", step: null, closable: false, daysLeft: null };
  }

  const steps = license.trial ? TRIAL_REMINDER_STEPS : PAID_REMINDER_STEPS;
  const daysLeft = differenceInCalendarDays(expiresAt, now);
  const step = [...steps].sort((a, b) => a - b).find((s) => s >= daysLeft);
  if (step === undefined) return null;

  return {
    state: "expiring",
    step,
    closable: step !== Math.min(...steps),
    daysLeft,
  };
}

export function isLicenseReminderDismissed(
  licenseId: string,
  reminder: LicenseReminder,
): boolean {
  if (!reminder.closable) return false;
  try {
    return (
      localStorage.getItem(LICENSE_REMINDER_KEY_PREFIX + licenseId) ===
      String(reminder.step)
    );
  } catch {
    return false;
  }
}

export function dismissLicenseReminder(licenseId: string, step: number): void {
  try {
    localStorage.setItem(LICENSE_REMINDER_KEY_PREFIX + licenseId, String(step));
  } catch {
    // storage unavailable, the bar simply shows again
  }
}

export function getEditionName(licenseType: LicenseType): string {
  if (licenseType === "starter") return "Starter";
  return licenseType === "business" ? "Business" : "Enterprise";
}
