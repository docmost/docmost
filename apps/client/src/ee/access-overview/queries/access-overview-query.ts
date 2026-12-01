import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  getMemberAccessGroups,
  getMemberAccessSpaces,
  getMemberAccessSummary,
} from "@/ee/access-overview/services/access-overview-service";

const PAGE_SIZE = 20;

export function useMemberAccessSummaryQuery(userId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["access-overview", "member", userId, "summary"],
    queryFn: () => getMemberAccessSummary(userId),
    enabled,
  });
}

export function useMemberAccessSpacesQuery(
  userId: string,
  query: string,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: ["access-overview", "member", userId, "spaces", query],
    queryFn: ({ pageParam }) =>
      getMemberAccessSpaces({
        userId,
        query,
        cursor: pageParam,
        limit: PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.nextCursor : undefined,
    enabled,
  });
}

export function useMemberAccessGroupsQuery(
  userId: string,
  query: string,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: ["access-overview", "member", userId, "groups", query],
    queryFn: ({ pageParam }) =>
      getMemberAccessGroups({
        userId,
        query,
        cursor: pageParam,
        limit: PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.nextCursor : undefined,
    enabled,
  });
}
