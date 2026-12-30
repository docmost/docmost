import api from "@/lib/api-client";
import { saveAs } from "file-saver";
import type {
  ImportIssue, ImportItem, ImportPlan, ImportRun, Page, PageFilters, RunInfo,
  RunStatus, RunSummary, SearchRoot, SourcePerson, TeamspacePreview,
} from "./notion-import.types";

const base = "/imports/notion";

async function post<T>(action: string, body: object, signal?: AbortSignal): Promise<T> {
  const response = await api.post<T>(base + action, body, { signal });
  return response.data;
}

export const listRuns = (offset: number, status?: RunStatus) =>
  post<Page<RunSummary>>("", { offset, limit: 20, status });
export const createRun = () => post<ImportRun>("/create", {});
export const getRun = (importId: string) => post<RunInfo>("/info", { importId });
export const connect = (importId: string, token: string, adminToken?: string, mapTeamspaces?: boolean) =>
  post<ImportRun>("/connect", { importId, token, adminToken, mapTeamspaces });
export const searchRoots = (importId: string, query: string, cursor?: string, signal?: AbortSignal) =>
  post<{ items: SearchRoot[]; nextCursor: string | null }>("/search", { importId, query, cursor }, signal);
export const getTeamspaces = (importId: string, refresh: boolean, signal?: AbortSignal) =>
  post<TeamspacePreview>("/teamspaces", { importId, refresh }, signal);
export const discover = (importId: string, planVersion: number, roots: string[]) =>
  post<ImportRun>("/discover", { importId, planVersion, roots });
export const excludeUnavailable = (importId: string, planVersion: number, roots: string[]) =>
  post<ImportRun>("/exclude-unavailable", { importId, planVersion, roots });
export const savePlan = (importId: string, planVersion: number, plan: ImportPlan) =>
  post<ImportRun>("/update-plan", { importId, planVersion, plan });
export const start = (importId: string, planVersion: number) =>
  post<ImportRun>("/start", { importId, planVersion });
export const applyAccess = (importId: string, planVersion: number, keepPrivate: boolean) =>
  post<ImportRun>("/apply-access", { importId, planVersion, keepPrivate });
export const changeStatus = (importId: string, action: "pause" | "resume" | "cancel" | "remove-credentials") =>
  post<ImportRun>("/" + action, { importId });
export const acknowledge = (importId: string, issueId: string) =>
  post<ImportRun>("/acknowledge", { importId, issueId });
export const resolveConflict = (importId: string, itemId: string, decision: "replace" | "skip") =>
  post<ImportRun>("/resolve", { importId, itemId, decision });

export function listItems(importId: string, filters: PageFilters = {}, signal?: AbortSignal) {
  return post<Page<ImportItem>>("/items", { importId, ...filters }, signal);
}
export function listPeople(importId: string, filters: PageFilters = {}, signal?: AbortSignal) {
  return post<Page<SourcePerson>>("/items", { importId, ...filters, type: "user" }, signal);
}
export function listIssues(importId: string, filters: PageFilters = {}, signal?: AbortSignal) {
  return post<Page<ImportIssue>>("/issues", { importId, ...filters }, signal);
}
export const getSnapshot = (importId: string, itemId: string) =>
  post<Record<string, unknown>>("/snapshot", { importId, itemId });

// Encode each page before fetching the next one. Reports never request private source snapshots.
export async function downloadReport(importId: string, signal: AbortSignal) {
  const summary = await post<RunInfo>("/report", { importId }, signal);
  const { id, sourceName, sourceWorkspaceId, status, phase, roots, rootTitles, userLabels, planVersion, plan, counts, issues,
    createdAt, updatedAt, completedAt, lastError } = summary;
  const parts: BlobPart[] = ['{"migration":', JSON.stringify({
    id, sourceName, sourceWorkspaceId, status, phase, roots, rootTitles, userLabels, planVersion, plan, counts, issues,
    createdAt, updatedAt, completedAt, lastError,
  })];
  const itemTypes = [...new Set((counts || []).map((group) => group.sourceType))].filter((type) => type !== "user");
  for (const [key, read] of [
    ["items", listItems], ["people", listPeople], ["issues", listIssues],
  ] as const) {
    parts.push(',"' + key + '":[');
    let wroteRows = false;
    for (const type of key === "items" && itemTypes.length ? itemTypes : [undefined]) {
      let offset = 0;
      for (;;) {
        const page = await read(importId, { offset, limit: 200, type }, signal);
        if (page.items.length) {
          if (wroteRows) parts.push(",");
          parts.push(JSON.stringify(page.items).slice(1, -1));
          wroteRows = true;
        }
        if (!page.hasMore) break;
        if (!page.items.length) throw new Error("Invalid report pagination");
        offset += page.items.length;
      }
    }
    parts.push("]");
  }
  parts.push("}");
  const current = await post<RunInfo>("/report", { importId }, signal);
  if (current.generation !== summary.generation || current.planVersion !== planVersion ||
      current.status !== status || current.phase !== phase) {
    throw new Error("stale-report");
  }
  if (!signal.aborted) saveAs(new Blob(parts, { type: "application/json" }), "notion-migration-" + id + ".json");
}
