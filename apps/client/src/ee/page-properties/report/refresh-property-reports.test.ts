import { QueryClient } from "@tanstack/react-query";
import { expect, it, vi } from "vitest";
import { refreshPropertyReports } from "./refresh-property-reports";
import { refreshSystemPageProperties } from "../refresh-system-page-properties";

const panel = (id: string) => ["page-properties", "viewer", id];
const report = (type: string, labels: string[] = []) => [
  "page-property-report",
  "viewer",
  "source",
  { fields: [{ type }], labels },
];

it("refreshes only the affected page's system properties on label and verification edits", async () => {
  const client = new QueryClient();
  const labels = panel("labels"),
    other = panel("other"),
    custom = panel("custom"),
    verified = panel("verified");
  client.setQueryData(labels, [{ type: "pageLabels" }]);
  client.setQueryData(other, [{ type: "pageLabels" }]);
  client.setQueryData(custom, [{ type: "text" }]);
  client.setQueryData(verified, [{ type: "verificationStatus" }]);
  const withLabels = report("pageLabels"),
    withFilter = report("text", ["ops"]);
  const status = report("verificationStatus"),
    ordinary = report("text");
  for (const key of [withLabels, withFilter, status, ordinary])
    client.setQueryData(key, {});
  const stale = (key: unknown[]) => client.getQueryState(key)?.isInvalidated;

  await refreshSystemPageProperties(client, "verificationStatus", "verified");
  expect(stale(verified)).toBe(true);
  expect(stale(labels)).toBe(false);
  await refreshSystemPageProperties(client, "pageLabels", "labels");
  expect(stale(labels)).toBe(true);
  expect([other, custom].map(stale)).toEqual([false, false]);
  expect([withLabels, withFilter, status, ordinary].some(stale)).toBe(false);
  client.clear();
});

it("retains a second source change received during an in-flight report refresh", async () => {
  const client = new QueryClient();
  const keys = [
    report("verificationStatus"),
    report("pageLabels"),
    report("number"),
  ];
  for (const key of keys) client.setQueryData(key, {});
  const invalidate = client.invalidateQueries.bind(client);
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  vi.spyOn(client, "invalidateQueries").mockImplementationOnce(
    async (filters) => {
      await hold;
      await invalidate(filters);
    },
  );
  const inFlight = refreshPropertyReports(client, "verificationStatus");
  await refreshPropertyReports(client, "pageLabels");
  release();
  await inFlight;
  expect(keys.map((key) => client.getQueryState(key)?.isInvalidated)).toEqual([
    true,
    true,
    false,
  ]);
  await refreshPropertyReports(client);
  expect(client.getQueryState(keys[2])?.isInvalidated).toBe(true);
  client.clear();
});
