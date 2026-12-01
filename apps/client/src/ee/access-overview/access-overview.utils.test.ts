import { describe, expect, it } from "vitest";
import { formatAccessRoute } from "./access-overview.utils";

const t = ((key: string, values?: Record<string, unknown>) =>
  key.replace(/{{(\w+)}}/g, (_m, name) => String(values?.[name] ?? ""))) as any;

const engineering = { id: "g1", name: "Engineering" };
const design = { id: "g2", name: "Design" };

describe("formatAccessRoute", () => {
  it("says direct when there are no groups", () => {
    expect(formatAccessRoute({ isDirect: true, groups: [] }, t)).toBe("Direct");
  });

  it("names the groups when access is not direct", () => {
    expect(
      formatAccessRoute({ isDirect: false, groups: [engineering] }, t),
    ).toBe("Via Engineering");
  });

  it("combines direct access with groups", () => {
    expect(
      formatAccessRoute({ isDirect: true, groups: [engineering, design] }, t),
    ).toBe("Direct, via Engineering, Design");
  });
});
