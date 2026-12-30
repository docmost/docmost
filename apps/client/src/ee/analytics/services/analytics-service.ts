import api from "@/lib/api-client";
import {
  IAnalyticsMembers,
  IAnalyticsOverview,
  IAnalyticsPages,
  IAnalyticsSearches,
  IAnalyticsSpaces,
  IMembersParams,
  IPageAnalytics,
  IPageViewers,
  IPeriodParams,
} from "@/ee/analytics/types/analytics.types";

export async function getPageAnalytics(
  params: IPeriodParams & { pageId: string },
  signal?: AbortSignal,
): Promise<IPageAnalytics> {
  const req = await api.post("/analytics/page", params, { signal });
  return req.data;
}

export async function getPageAnalyticsSummary(
  pageId: string,
  signal?: AbortSignal,
): Promise<{ viewers: number }> {
  const req = await api.post("/analytics/page/summary", { pageId }, { signal });
  return req.data;
}

export async function getPageViewers(
  params: IPeriodParams & { pageId: string; cursor: string },
  signal?: AbortSignal,
): Promise<IPageViewers> {
  const req = await api.post("/analytics/page/viewers", params, { signal });
  return req.data;
}

export async function getSpaceOverview(
  params: IPeriodParams & { spaceId: string },
): Promise<IAnalyticsOverview> {
  const req = await api.post("/analytics/space", params);
  return req.data;
}

export async function getSpacePages(
  params: IPeriodParams & { spaceId: string },
): Promise<IAnalyticsPages> {
  const req = await api.post("/analytics/space/pages", params);
  return req.data;
}

export async function getSpaceMembers(
  params: IPeriodParams & IMembersParams & { spaceId: string },
): Promise<IAnalyticsMembers> {
  const req = await api.post("/analytics/space/members", params);
  return req.data;
}

export async function getWorkspaceOverview(
  params: IPeriodParams,
): Promise<IAnalyticsOverview> {
  const req = await api.post("/analytics/workspace", params);
  return req.data;
}

export async function getWorkspacePages(
  params: IPeriodParams,
): Promise<IAnalyticsPages> {
  const req = await api.post("/analytics/workspace/pages", params);
  return req.data;
}

export async function getWorkspaceSpaces(
  params: IPeriodParams,
): Promise<IAnalyticsSpaces> {
  const req = await api.post("/analytics/workspace/spaces", params);
  return req.data;
}

export async function getWorkspaceMembers(
  params: IPeriodParams & IMembersParams,
): Promise<IAnalyticsMembers> {
  const req = await api.post("/analytics/workspace/members", params);
  return req.data;
}

export async function getWorkspaceSearches(
  params: IPeriodParams,
): Promise<IAnalyticsSearches> {
  const req = await api.post("/analytics/workspace/searches", params);
  return req.data;
}
