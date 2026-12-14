export const SYSTEM_PAGE_PROPERTY_TYPES = [
  'verificationStatus',
  'pageLabels',
  'pageCreator',
] as const;

export type SystemPagePropertyType =
  (typeof SYSTEM_PAGE_PROPERTY_TYPES)[number];
