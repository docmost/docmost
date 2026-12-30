export const runStatuses = [
  "draft", "discovering", "awaiting_review", "queued", "running", "paused",
  "needs_attention", "completed", "failed", "canceled",
] as const;
export type RunStatus = (typeof runStatuses)[number];

export type Grant = {
  userId?: string;
  groupId?: string;
  role: "reader" | "writer" | "admin";
};
export type PlannedSpace = {
  id: string;
  name: string;
  slug: string;
  description?: string;
  roots: string[];
  grants: Grant[];
};
export type PlannedGroup = { id: string; name: string; memberIds: string[] };
export type PageRule = { pageId: string; access: "inherit" | "restricted"; grants: Grant[] };
export type PlannedUser = { sourceId: string; mode: "match" | "provision" | "provision_inactive" };
export type ImportPlan = {
  version: 1;
  sourceWorkspaceId?: string;
  spaces: PlannedSpace[];
  users: PlannedUser[];
  groups: PlannedGroup[];
  pagePermissions: PageRule[];
};

export type RunSummary = {
  id: string;
  sourceName: string | null;
  status: RunStatus;
  phase: string;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
};
export type ImportRun = RunSummary & {
  actorId: string | null;
  connected: boolean;
  sourceWorkspaceId: string | null;
  generation: number;
  roots: string[];
  plan: ImportPlan | null;
  planVersion: number;
  lastError: string | null;
};
export type RunInfo = ImportRun & {
  counts: { sourceType: string; stage: string; count: number }[];
  issues: { severity: string; count: number }[];
  defaultSpaces: { name: string; slug: string; role: string }[];
  rootTitles: Record<string, string | null>;
  unavailableRoots: { ids: string[]; canExclude: boolean } | null;
  userLabels?: Record<string, string>;
  defaultUsers?: PlannedUser[];
  checkingTeamspaces?: boolean;
  canBrowseTeamspaces?: boolean;
  teamspaces?: { name: string; slug: string; roots: string[]; memberIds: string[]; skippedMembers: number; manualViewers?: boolean }[];
};
export type ImportItem = {
  id: string;
  sourceType: string;
  sourceId: string;
  sourceScopeId: string;
  parentId: string | null;
  rootId: string | null;
  title: string | null;
  destinationId: string | null;
  spaceId: string | null;
  stage: string;
  keepSnapshot: boolean;
  slug?: string;
  attempts?: number;
  permissionAction?:
    | { type: "restrict"; pageId: string; targetType?: "row_container"; protectRows?: boolean }
    | { type: "pageGrant" | "spaceGrant"; target: string; targetType?: "row_container"; role: string; userId?: string; groupId?: string }
    | { type: "membership"; groupId: string; userId: string };
};
export type SourcePerson = {
  sourceId: string;
  name: string;
  email: string | null;
  userType: string;
  destinationId: string | null;
  provisioned: boolean;
};
export type ImportIssue = {
  id: string;
  code: string;
  detail: string;
  severity: string;
  sourceId: string;
  phase: string;
  acknowledgedAt: string | null;
};
export type SearchRoot = { id: string; title: string; type: string };
export type TeamspacePreview =
  | { status: "searching" | "reporting"; count: number }
  | { status: "failed" }
  | { status: "ready"; teams: { name: string; roots: SearchRoot[] }[]; unmatched: number; incomplete: boolean };
export type Page<T> = { items: T[]; hasMore: boolean };
export type PageFilters = { offset?: number; limit?: number; type?: string; stage?: string; query?: string };
export type RunActions = {
  busy: boolean;
  execute: <T>(operation: () => Promise<T>) => Promise<T | undefined>;
};
