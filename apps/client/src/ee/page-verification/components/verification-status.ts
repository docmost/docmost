import classes from "./verification-status.module.css";
import { VerificationStatus } from "@/ee/page-verification/types/page-verification.types";

const STATUS_COLORS: Record<VerificationStatus, string> = {
  verified: "blue",
  approved: "blue",
  expiring: "orange",
  invalidated: "orange",
  in_approval: "orange",
  expired: "red",
  obsolete: "red",
  draft: "gray",
  none: "gray",
};

export function getStatusBadgeColor(status: VerificationStatus): string {
  return STATUS_COLORS[status] ?? "gray";
}

const STATUS_TEXT_CLASSES: Record<string, string> = {
  blue: classes.blue,
  orange: classes.orange,
  red: classes.red,
  gray: classes.gray,
};

export function getStatusTextClassName(status: VerificationStatus): string {
  return STATUS_TEXT_CLASSES[getStatusBadgeColor(status)];
}

export function getStatusLabel(
  status: VerificationStatus,
  t: (key: string) => string,
): string {
  switch (status) {
    case "verified":
      return t("Verified");
    case "expiring":
      return t("Review needed");
    case "expired":
      return t("Verification expired");
    case "invalidated":
      return t("Unverified changes");
    case "draft":
      return t("Draft");
    case "in_approval":
      return t("In approval");
    case "approved":
      return t("Approved");
    case "obsolete":
      return t("Obsolete");
    default:
      return "";
  }
}
