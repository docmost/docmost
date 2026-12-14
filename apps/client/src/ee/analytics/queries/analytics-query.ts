import {
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
  UseQueryResult,
} from "@tanstack/react-query";
import {
  getPageAnalytics,
  getPageViewers,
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
  IAnalyticsPeriod,
  IAnalyticsSearches,
  IAnalyticsSpaces,
  IMembersParams,
  IPageAnalytics,
  IPageViewers,
  IPeriodParams,
} from "@/ee/analytics/types/analytics.types";

const ANALYTICS_STALE_TIME = 60_000;

export function usePageAnalyticsQuery(
  pageId: string | undefined,
  period: IPeriodParams,
): UseQueryResult<IPageAnalytics, Error> {
  return useQuery({
    queryKey: ["analytics", "page", pageId, period],
    queryFn: ({ signal }) => getPageAnalytics({ pageId, ...period }, signal),
    enabled: !!pageId,
    placeholderData: keepPreviousData,
    staleTime: ANALYTICS_STALE_TIME,
    gcTime: 0,
  });
}

export function usePageViewersQuery(
  pageId: string,
  { days, timezone, to }: IAnalyticsPeriod,
  firstPage: IPageViewers,
) {
  return useInfiniteQuery({
    queryKey: ["analytics", "page-viewers", pageId, days, timezone, to],
    initialData: { pages: [firstPage], pageParams: [null] },
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      pageParam
        ? getPageViewers({ pageId, days, timezone, cursor: pageParam }, signal)
        : firstPage,
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: Infinity,
    gcTime: 0,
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
