import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { getGroupMembers } from "@/features/group/services/group-service";
import {
  getGroupAccessSpaces,
  getGroupAccessSummary,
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
    staleTime: 0,
    refetchOnMount: true,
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
    staleTime: 0,
    refetchOnMount: true,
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
    staleTime: 0,
    refetchOnMount: true,
  });
}

export function useGroupAccessSummaryQuery(groupId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["access-overview", "group", groupId, "summary"],
    queryFn: () => getGroupAccessSummary(groupId),
    enabled,
    staleTime: 0,
    refetchOnMount: true,
  });
}

export function useGroupAccessSpacesQuery(
  groupId: string,
  query: string,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: ["access-overview", "group", groupId, "spaces", query],
    queryFn: ({ pageParam }) =>
      getGroupAccessSpaces({
        groupId,
        query,
        cursor: pageParam,
        limit: PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.nextCursor : undefined,
    enabled,
    staleTime: 0,
    refetchOnMount: true,
  });
}

export function useGroupAccessMembersQuery(
  groupId: string,
  query: string,
  enabled: boolean,
) {
  return useInfiniteQuery({
    queryKey: ["access-overview", "group", groupId, "members", query],
    queryFn: ({ pageParam }) =>
      getGroupMembers(groupId, {
        query,
        cursor: pageParam,
        limit: PAGE_SIZE,
      }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasNextPage ? lastPage.meta.nextCursor : undefined,
    enabled,
    staleTime: 0,
    refetchOnMount: true,
  });
}
