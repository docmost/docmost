import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import api from "@/lib/api-client";
import type { PagePropertyList } from "./page-property.types";
import {
  refreshSystemPageProperties,
  refreshValues,
} from "./refresh-system-page-properties";

vi.mock("@/lib/api-client", () => ({ default: { post: vi.fn() } }));

const panel = (id: string) => ["page-properties", "viewer", id];
it("refreshes only the affected page's system properties on label and verification edits", async () => {
  const client = new QueryClient();
  const labels = panel("labels"),
    other = panel("other"),
    custom = panel("custom"),
    verified = panel("verified");
  client.setQueryData(labels, {
    properties: [{ type: "pageLabels" }],
    permissions: { canEdit: true },
  });
  client.setQueryData(other, {
    properties: [{ type: "pageLabels" }],
    permissions: { canEdit: true },
  });
  client.setQueryData(custom, {
    properties: [{ type: "text" }],
    permissions: { canEdit: true },
  });
  client.setQueryData(verified, {
    properties: [{ type: "verificationStatus" }],
    permissions: { canEdit: true },
  });
  const stale = (key: unknown[]) => client.getQueryState(key)?.isInvalidated;

  await refreshSystemPageProperties(client, "verificationStatus", "verified");
  expect(stale(verified)).toBe(true);
  expect(stale(labels)).toBe(false);
  await refreshSystemPageProperties(client, "pageLabels", "labels");
  expect(stale(labels)).toBe(true);
  expect([other, custom].map(stale)).toEqual([false, false]);
  client.clear();
});

it.each(["permission", "missing", "definition", "wrong field"])(
  "does not merge a partial response after a change to %s",
  async (change) => {
    const client = new QueryClient();
    const key = panel("one");
    const field = {
      id: "one",
      schemaVersion: 1,
      type: "text",
      value: "Current",
    };
    const current = {
      properties: [field],
      permissions: { canEdit: true },
    } as PagePropertyList;
    client.setQueryData(key, current);
    vi.mocked(api.post).mockResolvedValueOnce({
      data: {
        properties:
          change === "missing"
            ? []
            : [
                {
                  ...field,
                  id: change === "wrong field" ? "other" : field.id,
                  schemaVersion:
                    change === "definition" ? 2 : field.schemaVersion,
                  value: "Partial",
                },
              ],
        permissions: { canEdit: change !== "permission" },
      },
    });
    await refreshValues(client, "one", key, current, ["one"]);
    if (change === "permission") {
      expect(client.getQueryData(key)).toBeUndefined();
    } else {
      expect(client.getQueryData(key)).toEqual(current);
      expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    }
    client.clear();
  },
);
