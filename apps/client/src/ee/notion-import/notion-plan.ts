import { nanoid } from "nanoid";
import { z } from "zod";
import { computeSpaceSlug } from "@/lib/utils";
import type { Grant, ImportPlan, PlannedSpace, PlannedUser, RunInfo, RunStatus } from "./notion-import.types";

export const working = (status: RunStatus) =>
  status === "discovering" || status === "queued" || status === "running";
export const finished = (status: RunStatus) => status === "completed" || status === "canceled";

export const statusLabels: Record<RunStatus, string> = {
  draft: "Draft", discovering: "Discovering content", awaiting_review: "Awaiting review",
  queued: "Queued", running: "Running", paused: "Paused", needs_attention: "Needs attention",
  completed: "Completed", failed: "Failed", canceled: "Canceled",
};
const stageLabels: Record<string, string> = {
  preflight: "Discovery", identities: "People and groups", spaces: "Spaces", skeletons: "Page hierarchy",
  schema: "Base properties", views: "Base views", content: "Page content", rows: "Base rows",
  relation_schema: "Base relation properties", relations: "Base row links", relation_links: "Waiting for related rows",
  verification: "Verification", permissions: "Access", discovered: "Discovered", skeleton: "Page created",
  pending: "Pending", body: "Content imported", done: "Done", skipped: "Skipped", conflict: "Conflict",
  page: "Page", database: "Database", data_source: "Data source", group: "Group", comment: "Comment",
  view: "View", user: "Notion user", space: "Space", action: "Planned action", block: "Block", upload: "Upload",
  base_row: "Base row", attachment: "Attachment", matched: "Matched account", provisioned: "Member created",
  unmapped: "No account", verified: "Verified",
  reader: "Can view", writer: "Can edit", admin: "Space admin", warning: "Warning", error: "Error", info: "Information",
};
export const stageLabel = (value: string) => stageLabels[value] ?? value;

export function sourceIdentityTypeLabel(type: string) {
  if (type === "person") return "Person";
  if (type === "bot") return "Bot";
  return "Unknown type";
}

export function rootId(input: string): string | null {
  let path = input.trim();
  if (/^https?:\/\//i.test(path)) {
    try { path = new URL(path).pathname.replace(/\/$/, "").split("/").pop(); }
    catch { return null; }
  }
  const id = path.match(/(?:^|[-/])([\da-f]{32}|[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12})$/i)?.[1];
  if (!id) return null;
  const clean = id.replace(/-/g, "").toLowerCase();
  return [clean.slice(0, 8), clean.slice(8, 12), clean.slice(12, 16), clean.slice(16, 20), clean.slice(20)].join("-");
}

export function newSpace(name = "", roots: string[] = []): PlannedSpace {
  return { id: nanoid(), name, slug: computeSpaceSlug(name).toLowerCase().slice(0, 100), roots, grants: [] };
}

export function accountLabel(mode?: PlannedUser["mode"]) {
  if (mode === "match") return "Match exact email";
  if (mode === "provision") return "Create active member";
  if (mode === "provision_inactive") return "Create deactivated member";
  return "No account";
}

export function initialPlan(run: RunInfo): ImportPlan {
  if (run.plan) {
    if (!run.defaultUsers) return run.plan;
    const saved = new Map(run.plan.users.map(user => [user.sourceId, user.mode]));
    if (run.defaultUsers.length === saved.size && run.defaultUsers.every(user => user.mode === saved.get(user.sourceId))) return run.plan;
    return { ...run.plan, users: run.defaultUsers };
  }
  const name = (run.sourceName || "Notion").slice(0, 100);
  return {
    version: 1, sourceWorkspaceId: run.sourceWorkspaceId,
    spaces: [newSpace(name, run.roots)], users: run.defaultUsers ?? [], groups: [], pagePermissions: [],
  };
}

export const subjectKey = (grant: Pick<Grant, "groupId" | "userId">) =>
  grant.groupId ? "group/" + grant.groupId : "user/" + grant.userId;
export const summaryCounts = (plan: ImportPlan) => ({
  spaces: plan.spaces.length, roots: plan.spaces.reduce((sum, space) => sum + space.roots.length, 0),
  matched: plan.users.filter((u) => u.mode === "match").length,
  provisioned: plan.users.filter((u) => u.mode === "provision").length,
  inactive: plan.users.filter((u) => u.mode === "provision_inactive").length,
  groups: plan.groups.length, memberships: plan.groups.reduce((sum, g) => sum + g.memberIds.length, 0),
  spaceGrants: plan.spaces.reduce((sum, s) => sum + s.grants.length, 0),
  restrictions: plan.pagePermissions.filter((p) => p.access === "restricted").length,
  pageGrants: plan.pagePermissions.reduce((sum, p) => sum + p.grants.length, 0),
});

const sourceId = z.string().trim().min(1).max(256);
const pageGrant = z.object({
  userId: sourceId.optional(), groupId: sourceId.optional(), role: z.enum(["reader", "writer"]),
}).strict().refine((g) => Boolean(g.userId) !== Boolean(g.groupId));
const manifestSchema = z.object({
  version: z.literal(1), sourceWorkspaceId: sourceId.optional(),
  groups: z.array(z.object({
    id: sourceId, name: z.string().trim().min(1).max(100), memberIds: z.array(sourceId).max(50000),
  }).strict()).max(5000).default([]),
  pagePermissions: z.array(z.object({
    pageId: sourceId, access: z.enum(["inherit", "restricted"]), grants: z.array(pageGrant).max(10000).default([]),
  }).strict()).max(50000).default([]),
}).strict();

const duplicates = (values: string[]) => new Set(values).size !== values.length;

export function planError(plan: ImportPlan, roots: string[]): string | undefined {
  if (plan.spaces.some((s) => s.name.trim().length < 2 || !/^[a-z\d][a-z\d_-]{1,99}$/i.test(s.slug))) {
    return "Enter a name and a valid slug for each new space.";
  }
  if (duplicates(plan.spaces.map((s) => s.slug.toLowerCase()))) return "Each new space needs a unique slug.";
  const assigned = plan.spaces.flatMap((s) => s.roots);
  const selected = new Set(assigned);
  if (plan.spaces.some((s) => !s.roots.length) || assigned.length !== roots.length ||
      duplicates(assigned) || roots.some((id) => !selected.has(id))) {
    return "Choose a space for each selected page or database and assign at least one to each space.";
  }
  if (plan.groups.some((g) => !g.name.trim()) || duplicates(plan.groups.map((g) => g.name.trim().toLowerCase()))) {
    return "Give every group a unique name.";
  }
  const users = new Set(plan.users.map((u) => u.sourceId));
  const groups = new Set(plan.groups.map((g) => g.id));
  if (plan.groups.some((g) => duplicates(g.memberIds) || g.memberIds.some((id) => !users.has(id)))) {
    return "Each group member needs a reviewed account mapping.";
  }
  for (const rule of [...plan.spaces, ...plan.pagePermissions]) {
    if ("access" in rule && rule.access === "inherit" && rule.grants.length) return "Inherited pages cannot have individual grants.";
    if (duplicates(rule.grants.map(subjectKey))) return "Choose one role per person or group on each target.";
    if (rule.grants.some((g) => g.groupId ? !groups.has(g.groupId) : !users.has(g.userId))) {
      return "Review the account or group for each grant.";
    }
  }
}

export function readManifest(text: string, plan: ImportPlan, workspaceId: string): ImportPlan {
  let json: unknown;
  try { json = JSON.parse(text); } catch { throw new Error("Enter a valid JSON access manifest."); }
  const parsed = manifestSchema.safeParse(json);
  if (!parsed.success) throw new Error("Use a version 1 manifest with valid groups, page rules and roles.");
  const manifest = parsed.data;
  if (manifest.sourceWorkspaceId && manifest.sourceWorkspaceId !== workspaceId) {
    throw new Error("This manifest belongs to a different Notion workspace.");
  }
  if (duplicates(manifest.groups.map((g) => g.id)) || duplicates(manifest.pagePermissions.map((p) => p.pageId))) {
    throw new Error("The manifest contains a duplicate group or page rule.");
  }
  const groups = new Map(plan.groups.map((g) => [g.id, g]));
  const rules = new Map(plan.pagePermissions.map((r) => [r.pageId, r]));
  for (const group of manifest.groups) groups.set(group.id, group);
  for (const rule of manifest.pagePermissions) rules.set(rule.pageId, rule);
  return { ...plan, groups: [...groups.values()], pagePermissions: [...rules.values()] };
}
