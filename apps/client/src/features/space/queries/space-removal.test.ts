import { describe, expect, it, vi } from "vitest";
import { QueryClient } from "@tanstack/react-query";

vi.mock("@/main.tsx", async () => ({
  queryClient: new (await import("@tanstack/react-query")).QueryClient(),
}));

const { applySpaceRemoval } = await import("./space-query");

describe("applySpaceRemoval", () => {
  it("drops every cached copy of the removed space and keeps the others", () => {
    const qc = new QueryClient();
    qc.setQueryData(["space", "space-1"], { id: "space-1", slug: "eng" });
    qc.setQueryData(["space", "eng"], { id: "space-1", slug: "eng" });
    qc.setQueryData(["space", "space-2"], { id: "space-2", slug: "ops" });
    applySpaceRemoval(qc, "space-1");
    expect(qc.getQueryData(["space", "space-1"])).toBeUndefined();
    expect(qc.getQueryData(["space", "eng"])).toBeUndefined();
    expect(qc.getQueryData(["space", "space-2"])).toEqual({
      id: "space-2",
      slug: "ops",
    });
  });
});
