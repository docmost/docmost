import {
  keepPreviousData,
  useQuery,
  UseQueryResult,
} from "@tanstack/react-query";
import {
  getPageAnalytics,
  getPageAnalyticsSummary,
  getSpaceMembers,
  getSpaceOverview,
  getSpacePages,
  getWorkspaceMembers,
  getWorkspaceOverview,
  getWorkspacePages,
  getWorkspaceSearches,
  getWorkspaceSpaces,
} from "@/ee/analytics/services/analytics-service";
import {
  IAnalyticsMembers,
  IAnalyticsOverview,
  IAnalyticsPages,
  IAnalyticsSearches,
  IAnalyticsSpaces,
  IMembersParams,
  IPageAnalytics,
  IPageAnalyticsSummary,
  IPeriodParams,
} from "@/ee/analytics/types/analytics.types";

const ANALYTICS_STALE_TIME = 60_000;

export function usePageAnalyticsQuery(
  pageId: string | undefined,
  period: IPeriodParams,
): UseQueryResult<IPageAnalytics, Error> {
  return useQuery({
    queryKey: ["analytics", "page", pageId, period],
    queryFn: () => getPageAnalytics({ pageId, ...period }),
    enabled: !!pageId,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function usePageAnalyticsSummaryQuery(
  pageId: string | undefined,
): UseQueryResult<IPageAnalyticsSummary, Error> {
  return useQuery({
    queryKey: ["analytics", "page-summary", pageId],
    queryFn: () => getPageAnalyticsSummary(pageId),
    enabled: !!pageId,
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function useSpaceOverviewQuery(
  spaceId: string | undefined,
  period: IPeriodParams,
): UseQueryResult<IAnalyticsOverview, Error> {
  return useQuery({
    queryKey: ["analytics", "space", spaceId, period],
    queryFn: () => getSpaceOverview({ spaceId, ...period }),
    enabled: !!spaceId,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function useSpacePagesQuery(
  spaceId: string | undefined,
  period: IPeriodParams,
): UseQueryResult<IAnalyticsPages, Error> {
  return useQuery({
    queryKey: ["analytics", "space-pages", spaceId, period],
    queryFn: () => getSpacePages({ spaceId, ...period }),
    enabled: !!spaceId,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function useSpaceMembersQuery(
  spaceId: string | undefined,
  period: IPeriodParams,
  params: IMembersParams,
): UseQueryResult<IAnalyticsMembers, Error> {
  return useQuery({
    queryKey: ["analytics", "space-members", spaceId, period, params],
    queryFn: () => getSpaceMembers({ spaceId, ...period, ...params }),
    enabled: !!spaceId,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function useWorkspaceOverviewQuery(
  period: IPeriodParams,
  enabled = true,
): UseQueryResult<IAnalyticsOverview, Error> {
  return useQuery({
    queryKey: ["analytics", "workspace", period],
    queryFn: () => getWorkspaceOverview(period),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function useWorkspacePagesQuery(
  period: IPeriodParams,
  enabled = true,
): UseQueryResult<IAnalyticsPages, Error> {
  return useQuery({
    queryKey: ["analytics", "workspace-pages", period],
    queryFn: () => getWorkspacePages(period),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function useWorkspaceSpacesQuery(
  period: IPeriodParams,
  enabled = true,
): UseQueryResult<IAnalyticsSpaces, Error> {
  return useQuery({
    queryKey: ["analytics", "workspace-spaces", period],
    queryFn: () => getWorkspaceSpaces(period),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function useWorkspaceMembersQuery(
  period: IPeriodParams,
  params: IMembersParams,
  enabled = true,
): UseQueryResult<IAnalyticsMembers, Error> {
  return useQuery({
    queryKey: ["analytics", "workspace-members", period, params],
    queryFn: () => getWorkspaceMembers({ ...period, ...params }),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function useWorkspaceSearchesQuery(
  period: IPeriodParams,
  enabled = true,
): UseQueryResult<IAnalyticsSearches, Error> {
  return useQuery({
    queryKey: ["analytics", "workspace-searches", period],
    queryFn: () => getWorkspaceSearches(period),
    enabled,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
  });
}
