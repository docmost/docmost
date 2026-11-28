import { describe, expect, it } from "vitest";
import { includeSpace, isInsideSpace } from "./space.utils";

const active = { id: "a", name: "Active" } as any;
const archived = { id: "b", name: "Old", archivedAt: new Date() } as any;

describe("includeSpace", () => {
  it("adds the archived space you are in to a list that left it out", () => {
    expect(includeSpace([active], archived).map((s) => s.id)).toEqual(["b", "a"]);
  });
  it("does not duplicate a space already in the list", () => {
    expect(includeSpace([active], active)).toHaveLength(1);
  });
  it("returns the list unchanged without a space", () => {
    expect(includeSpace([active], undefined)).toEqual([active]);
  });
});

describe("isInsideSpace", () => {
  it.each([
    ["/s/eng", true],
    ["/s/eng/p/roadmap-abc123", true],
    ["/s/engineering", false],
    ["/s/ENG/p/x", true],
    ["/s/ENGINEERING", false],
    ["/home", false],
  ])("%s is inside eng: %s", (pathname, expected) => {
    expect(isInsideSpace(pathname, "eng")).toBe(expected);
  });
});
