export type LicenseType = 'starter' | 'business' | 'enterprise';

export interface ILicenseInfo {
  id: string;
  customerName: string;
  seatCount: number;
  licenseType: LicenseType;
  issuedAt: Date;
  expiresAt: Date;
  graceEndsAt: Date;
  trial: boolean;
  seatLimitExceeded?: boolean;
}

export type LicenseReminder = {
  state: "expiring" | "grace" | "lapsed" | "over-seat-limit";
  step: number | null;
  closable: boolean;
  daysLeft: number | null;
};
