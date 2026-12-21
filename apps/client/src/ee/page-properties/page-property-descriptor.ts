import { IconShieldCheck, IconTags, IconUserPlus } from "@tabler/icons-react";
import { getDescriptor } from "@/ee/base/property-types/property-type.registry";
import { getStatusLabel } from "@/ee/page-verification/components/verification-status";
import type { VerificationStatus } from "@/ee/page-verification/types/page-verification.types";
import {
  isSystemPagePropertyType,
  type PageProperty,
  type PagePropertyType,
  type SystemPagePropertyType,
} from "./page-property.types";

export const SYSTEM_PAGE_PROPERTIES = {
  verificationStatus: {
    labelKey: "Verification status",
    icon: IconShieldCheck,
    descriptionKey: "Shows the current status from page verification.",
  },
  pageLabels: {
    labelKey: "Page labels",
    icon: IconTags,
    descriptionKey: "Shows the labels attached to this page.",
  },
  pageCreator: {
    labelKey: "Page creator",
    icon: IconUserPlus,
    descriptionKey: "Shows who created this page.",
  },
} satisfies Record<
  SystemPagePropertyType,
  { labelKey: string; icon: typeof IconTags; descriptionKey: string }
>;

export function getPagePropertyDescriptor(type: PagePropertyType) {
  return isSystemPagePropertyType(type)
    ? SYSTEM_PAGE_PROPERTIES[type]
    : getDescriptor(type);
}

export function pagePropertyName(
  { type, name }: Pick<PageProperty, "type" | "name">,
  t: (key: string) => string,
) {
  return isSystemPagePropertyType(type)
    ? t(SYSTEM_PAGE_PROPERTIES[type].labelKey)
    : name;
}

export const VERIFICATION_STATUSES: readonly VerificationStatus[] = [
  "none",
  "verified",
  "expiring",
  "expired",
  "invalidated",
  "draft",
  "in_approval",
  "approved",
  "obsolete",
];

export function verificationPropertyStatusLabel(
  status: VerificationStatus,
  t: (key: string) => string,
) {
  return status === "none" ? t("No verification") : getStatusLabel(status, t);
}
