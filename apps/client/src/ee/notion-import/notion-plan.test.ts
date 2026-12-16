import { describe, expect, it } from "vitest";
import { initialPlan, planError, readManifest, rootId } from "./notion-plan";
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
  it("requires a fresh review when an account appears before the migration starts", () => {
    const saved = plan();
    saved.users = [{ sourceId: "alex", mode: "provision" }];
    const current = initialPlan({ ...run, plan: saved, defaultUsers: [{ sourceId: "alex", mode: "match" }] });
    expect(current).not.toBe(saved);
    expect(current.users).toEqual([{ sourceId: "alex", mode: "match" }]);
  });
  it("rejects broadening roles, unknown formats, foreign workspaces and duplicate references", () => {
    for (const data of [
      { version: 2 }, { version: 1, sourceWorkspaceId: "other" }, { version: 1, users: [] },
      { version: 1, pagePermissions: [{ pageId: id, access: "restricted", grants: [{ userId: "alex", role: "commenter" }] }] },
      { version: 1, pagePermissions: [{ pageId: id, access: "restricted", grants: [{ userId: "alex", groupId: "g", role: "reader" }] }] },
      { version: 1, groups: [{ id: "g", name: "G", memberIds: [] }, { id: "g", name: "H", memberIds: [] }] },
    ]) expect(() => readManifest(JSON.stringify(data), plan(), "notion-a")).toThrow();
    const unknown = readManifest(JSON.stringify({ version: 1, groups: [{ id: "g", name: "Team", memberIds: ["unreviewed"] }] }), plan(), "notion-a");
    expect(planError(unknown, run.roots)).toMatch(/reviewed account/);
  });
  it("validates that every selected root is placed once and referenced people and groups were reviewed", () => {
    const draft = plan();
    draft.spaces[0].roots = [id, id];
    expect(planError(draft, [id, "other"])).toMatch(/each selected page or database/);
    draft.spaces[0].roots = [id];
    draft.spaces[0].grants = [{ groupId: "unknown", role: "writer" }];
    expect(planError(draft, [id])).toMatch(/account or group/);
  });
});
