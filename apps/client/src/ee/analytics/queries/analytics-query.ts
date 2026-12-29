import {
  keepPreviousData,
  type QueryKey,
  useInfiniteQuery,
  useQuery,
  UseQueryResult,
} from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { userAtom } from "@/features/user/atoms/current-user-atom";
import {
  getPageAnalytics,
  getPageAnalyticsSummary,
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
const PAGE_REPORT_CACHE_TIME = 5 * 60_000;

function keepReportFor(id: string | undefined) {
  return <T>(data: T, previous?: { queryKey: QueryKey }) =>
    previous?.queryKey[2] === id ? data : undefined;
}

function useWorkspaceReportViewer() {
  const user = useAtomValue(userAtom);
  return `${user?.id}:${user?.role}`;
}

export function usePageAnalyticsQuery(
  pageId: string | undefined,
  period: IPeriodParams,
): UseQueryResult<IPageAnalytics, Error> {
  return useQuery({
    queryKey: ["analytics", "page", pageId, period],
    queryFn: ({ signal }) => getPageAnalytics({ pageId, ...period }, signal),
    enabled: !!pageId,
    placeholderData: keepReportFor(pageId),
    staleTime: PAGE_REPORT_CACHE_TIME,
    gcTime: PAGE_REPORT_CACHE_TIME,
    refetchOnMount: true,
  });
}

export function usePageAnalyticsSummaryQuery(pageId: string) {
  return useQuery({
    queryKey: ["analytics", "page-summary", pageId],
    queryFn: ({ signal }) => getPageAnalyticsSummary(pageId, signal),
    staleTime: ANALYTICS_STALE_TIME,
    retry: false,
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
    placeholderData: keepReportFor(spaceId),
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
    placeholderData: keepReportFor(spaceId),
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
    placeholderData: keepReportFor(spaceId),
    staleTime: ANALYTICS_STALE_TIME,
  });
}

export function useWorkspaceOverviewQuery(
  period: IPeriodParams,
  enabled = true,
): UseQueryResult<IAnalyticsOverview, Error> {
  const viewer = useWorkspaceReportViewer();
  return useQuery({
    queryKey: ["analytics", "workspace", viewer, period],
    queryFn: () => getWorkspaceOverview(period),
    enabled,
    placeholderData: keepReportFor(viewer),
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
  const viewer = useWorkspaceReportViewer();
  return useQuery({
    queryKey: ["analytics", "workspace-spaces", viewer, period],
    queryFn: () => getWorkspaceSpaces(period),
    enabled,
    placeholderData: keepReportFor(viewer),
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
  const viewer = useWorkspaceReportViewer();
  return useQuery({
    queryKey: ["analytics", "workspace-searches", viewer, period],
    queryFn: () => getWorkspaceSearches(period),
    enabled,
    placeholderData: keepReportFor(viewer),
    staleTime: ANALYTICS_STALE_TIME,
  });
}
