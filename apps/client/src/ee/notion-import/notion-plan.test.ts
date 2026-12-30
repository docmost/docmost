import { describe, expect, it } from "vitest";
import { initialPlan, planError, rootId } from "./notion-plan";
import type { ImportPlan, RunInfo } from "./notion-import.types";

const id = "abcdefab-cdef-4abc-8def-abcdefabcdef";
const run = { sourceName: "Editorial", sourceWorkspaceId: "notion-a", roots: [id], plan: null } as RunInfo;
const plan = (): ImportPlan => ({ ...initialPlan(run), users: [{ sourceId: "alex", mode: "match" }] });

describe("Notion migration planning", () => {
  it("normalizes pasted links and IDs without treating a URL query or fragment as a root", () => {
    expect(rootId("https://www.notion.so/Handbook-" + id.replace(/-/g, "") + "?v=view#block")).toBe(id);
    expect(rootId(id.toUpperCase())).toBe(id);
    expect(rootId("https://www.notion.so/handbook?other=" + id)).toBeNull();
    expect(rootId("not-a-notion-id")).toBeNull();
  });
  it("starts with private spaces and every automatic account mapping, including people outside the first page", () => {
    const users = [{ sourceId: "alex", mode: "match" }, { sourceId: "sam", mode: "provision" }] as const;
    expect(initialPlan({ ...run, defaultUsers: [...users] })).toMatchObject({ spaces: [{ roots: [id], grants: [] }], groups: [], users, pagePermissions: [] });
  });
  it("leaves unmatched selections unassigned and keeps manual edits after review", () => {
    const discovery: RunInfo = {
      ...run, roots: [id, "other", "unknown"],
      defaultUsers: [{ sourceId: "alex", mode: "match" }, { sourceId: "sam", mode: "provision" }],
      teamspaces: [
        { name: "Projects", slug: "projects-2", roots: [id], memberIds: ["alex", "sam"], skippedMembers: 0 },
        { name: "Research", slug: "research", roots: ["other"], memberIds: ["sam"], skippedMembers: 1 },
      ],
    };
    const draft = initialPlan(discovery);
    expect(draft.spaces).toMatchObject([
      { name: "Projects", slug: "projects-2", roots: [id], grants: [{ userId: "alex", role: "reader" }, { userId: "sam", role: "reader" }] },
      { name: "Research", roots: ["other"], grants: [{ userId: "sam", role: "reader" }] },
    ]);
    expect(planError(draft, discovery.roots)).toMatch(/each selected page/);
    draft.spaces[1].roots.push("unknown");
    draft.spaces[1].grants = [];
    expect(planError(draft, discovery.roots)).toBeUndefined();
    expect(initialPlan({ ...discovery, plan: draft })).toBe(draft);
    expect(initialPlan({ ...discovery, teamspaces: [] }).spaces).toMatchObject([
      { name: "Editorial", roots: discovery.roots, grants: [] },
    ]);
  });
  it("requires a fresh review when an account appears before the migration starts", () => {
    const saved = plan();
    saved.users = [{ sourceId: "alex", mode: "provision" }];
    const current = initialPlan({ ...run, plan: saved, defaultUsers: [{ sourceId: "alex", mode: "match" }] });
    expect(current).not.toBe(saved);
    expect(current.users).toEqual([{ sourceId: "alex", mode: "match" }]);
  });
  it("validates that every selected root is placed once and referenced people and groups were reviewed", () => {
    const draft = plan();
    draft.spaces[0].roots = [id, id];
    expect(planError(draft, [id, "other"])).toMatch(/each selected page or database/);
    draft.spaces[0].roots = [id];
    draft.groups = [{ id: "g", name: "Team", memberIds: ["unreviewed"] }];
    expect(planError(draft, [id])).toMatch(/reviewed account/);
    draft.groups = [];
    draft.spaces[0].grants = [{ groupId: "unknown", role: "writer" }];
    expect(planError(draft, [id])).toMatch(/account or group/);
  });
});
