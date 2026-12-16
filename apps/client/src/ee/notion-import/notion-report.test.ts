import { afterEach, expect, it, vi } from "vitest";
import { saveAs } from "file-saver";
import api from "@/lib/api-client";
import { downloadReport } from "./notion-import.service";

vi.mock("@/lib/api-client", () => ({ default: { post: vi.fn() } }));
vi.mock("file-saver", () => ({ saveAs: vi.fn() }));
afterEach(() => vi.resetAllMocks());

async function readBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsText(blob);
  });
}

it("downloads all item, person and issue pages while excluding connection secrets and source snapshots", async () => {
  const summary = { id: "run", status: "completed", generation: 3, planVersion: 2, credentials: "excluded-fixture-secret" };
  const calls: [string, number][] = [];
  vi.mocked(api.post).mockImplementation(async (path, body) => {
    if (path.endsWith("/report")) return { data: summary };
    const { offset, type, limit } = body as { offset: number; type?: string; limit: number };
    const collection = type || path.split("/").pop();
    calls.push([collection, offset]);
    const length = collection === "issues" ? 401 : 201;
    const items = Array.from({ length: Math.max(0, Math.min(length - offset, limit)) }, (_, i) => ({ id: collection + (offset + i) }));
    return { data: { items, hasMore: offset + items.length < length } };
  });
  await downloadReport("run", new AbortController().signal);
  expect(calls).toEqual([["items", 0], ["items", 200], ["user", 0], ["user", 200], ["issues", 0], ["issues", 200], ["issues", 400]]);
  const [blob, filename] = vi.mocked(saveAs).mock.calls[0];
  const contents = await readBlob(blob as Blob);
  expect(filename).toBe("notion-migration-run.json");
  expect(contents).not.toContain("excluded-fixture-secret");
  const report = JSON.parse(contents);
  expect(report.items[200].id).toBe("items200");
  expect(report.people[200].id).toBe("user200");
  expect(report.issues[400].id).toBe("issues400");
  expect(api.post).not.toHaveBeenCalledWith("/imports/notion/snapshot", expect.anything(), expect.anything());
});

it("discards a report if rediscovery changes the inventory during download", async () => {
  let generation = 0;
  vi.mocked(api.post).mockImplementation(async (path) => ({ data: path.endsWith("/report")
    ? { id: "run", generation: ++generation, planVersion: 1 } : { items: [], hasMore: false } }));
  await expect(downloadReport("run", new AbortController().signal)).rejects.toThrow("stale-report");
  expect(saveAs).not.toHaveBeenCalled();
});
