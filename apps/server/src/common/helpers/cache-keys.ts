export const CacheKey = {
  LICENSE_VALID: (workspaceId: string) => `license:valid:${workspaceId}`,
  SPACE_ROLES: (userId: string, spaceId: string) =>
    `perm:space-roles:${userId}:${spaceId}`,
  SPACE_MEMBER_COUNT: (spaceId: string) => `space:member-count:${spaceId}`,
  PAGE_CAN_EDIT: (userId: string, pageId: string) =>
    `perm:can-edit:${userId}:${pageId}`,
  SIEM_LICENSED: (workspaceId: string) => `siem:licensed:${workspaceId}`,
  LATEST_VERSION: 'version:latest',
};

// Permission caches dedupe repeated checks within and across short request bursts.
// 5s keeps staleness on revocations bounded.
export const PERMISSION_CACHE_TTL_MS = 5_000;

export const SPACE_MEMBER_COUNT_TTL_MS = 30_000;
export const LATEST_VERSION_CACHE_TTL_MS = 60 * 60_000;
