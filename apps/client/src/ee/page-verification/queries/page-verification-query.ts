import { useEffect, useState } from "react";
import {
  type QueryClient,
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  UseQueryResult,
} from "@tanstack/react-query";
import {
  IPageVerificationInfo,
  ISetupVerification,
  IUpdateVerification,
  IVerificationChanges,
  VerificationDecision,
  IVerificationListItem,
  IVerificationListParams,
} from "@/ee/page-verification/types/page-verification.types";
import {
  getVerificationChanges,
  getReviewRevision,
  getVerificationInfo,
  getVerificationList,
  markObsolete,
  rejectApproval,
  removeVerification,
  setupVerification,
  submitForApproval,
  updateVerification,
  verifyPage,
} from "@/ee/page-verification/services/page-verification-service";
import { useAtomValue } from "jotai";
import { userAtom } from "@/features/user/atoms/current-user-atom";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { notifications } from "@mantine/notifications";
import { useTranslation } from "react-i18next";
import { refreshSystemPageProperties } from "@/ee/page-properties/refresh-system-page-properties";
import { IPagination } from "@/lib/types";

// An answer this recent already counts as the check for a page being opened.
const ENTRY_CHECK_FRESH_MS = 5_000;

export function usePageVerificationInfoQuery(
  pageId: string | undefined,
  checkOnEntry = false,
): UseQueryResult<IPageVerificationInfo, Error> {
  const queryClient = useQueryClient();
  return useQuery({
    queryKey: ["page-verification-info", pageId],
    queryFn: async () => {
      const info = await getVerificationInfo(pageId!);
      // A slug lookup also answers for the page id, which the lock and live updates use.
      if (info.pageId && info.pageId !== pageId)
        queryClient.setQueryData(["page-verification-info", info.pageId], info);
      return info;
    },
    enabled: !!pageId,
    refetchOnMount: checkOnEntry ? "always" : true,
    ...(checkOnEntry && { staleTime: ENTRY_CHECK_FRESH_MS }),
    retryOnMount: false,
  });
}

// every open fetches again: the server flushes pending edits first
export function usePageVerificationChangesQuery(
  pageId: string | undefined,
  enabled: boolean,
): UseQueryResult<IVerificationChanges, Error> {
  const user = useAtomValue(userAtom);
  const includeProperties = useHasFeature(Feature.PAGE_PROPERTIES) && !!user;
  const client = useQueryClient();
  const query = useQuery({
    queryKey: [
      "page-verification-changes",
      pageId,
      user?.id,
      includeProperties,
    ],
    queryFn: () => getVerificationChanges(pageId!, includeProperties),
    enabled: enabled && !!pageId,
    staleTime: 0,
    gcTime: 0,
  });
  // A comparison and its confirmation must refer to the same server snapshot.
  const revision = includeProperties ? query.data?.reviewRevision : undefined;
  useEffect(() => {
    if (!enabled || query.isError || !revision) return;
    const queryKey = ["page-verification-revision", pageId, user?.id];
    void client.cancelQueries({ queryKey });
    client.setQueryData(queryKey, revision);
  }, [client, pageId, user?.id, revision, enabled, query.isError]);
  return query;
}

export function useReviewConfirmation(pageId: string, enabled: boolean) {
  const user = useAtomValue(userAtom);
  const [confirmation, setConfirmation] = useState<string>();
  useEffect(() => setConfirmation(undefined), [user?.id, pageId, enabled]);
  const query = useQuery({
    queryKey: ["page-verification-revision", pageId, user?.id],
    queryFn: ({ signal }) => getReviewRevision(pageId, signal),
    enabled,
    gcTime: 0,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const reviewRevision =
    enabled && !query.isError && !query.isFetching ? query.data : undefined;
  const reviewKey =
    reviewRevision && [user?.id, pageId, reviewRevision].join("/");
  return {
    reviewRevision,
    reviewKey,
    confirmed: !!reviewKey && confirmation === reviewKey,
    setConfirmed: (value: boolean) =>
      setConfirmation(value ? reviewKey : undefined),
    reset: () => {
      setConfirmation(undefined);
      void query.refetch();
    },
    failed: query.isError,
  };
}

function refreshVerification(client: QueryClient, pageId: string) {
  void client.invalidateQueries({
    queryKey: ["page-verification-revision", pageId],
  });
  void client.invalidateQueries({
    queryKey: ["page-verification-info", pageId],
  });
  void refreshSystemPageProperties(client, "verificationStatus", pageId);
}

export function useSetupVerificationMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, ISetupVerification>({
    mutationFn: (data) => setupVerification(data),
    onSuccess: (_, variables) => {
      refreshVerification(queryClient, variables.pageId);
      notifications.show({ message: t("Verification enabled") });
    },
    onError: (error) => {
      const errorMessage = error["response"]?.data?.message;
      notifications.show({
        message: errorMessage || t("Failed to enable verification"),
        color: "red",
      });
    },
  });
}

export function useUpdateVerificationMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, IUpdateVerification>({
    mutationFn: (data) => updateVerification(data),
    onSuccess: (_, variables) => {
      refreshVerification(queryClient, variables.pageId);
      notifications.show({ message: t("Verification updated") });
    },
    onError: (error) => {
      const errorMessage = error["response"]?.data?.message;
      notifications.show({
        message: errorMessage || t("Failed to update verification"),
        color: "red",
      });
    },
  });
}

export function useRemoveVerificationMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, string>({
    mutationFn: (pageId) => removeVerification(pageId),
    onSuccess: (_, pageId) => {
      refreshVerification(queryClient, pageId);
      notifications.show({ message: t("Verification removed") });
    },
    onError: (error) => {
      const errorMessage = error["response"]?.data?.message;
      notifications.show({
        message: errorMessage || t("Failed to remove verification"),
        color: "red",
      });
    },
  });
}

export function useVerifyPageMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, VerificationDecision>({
    mutationFn: verifyPage,
    onSuccess: (_, { pageId }) => {
      refreshVerification(queryClient, pageId);
      notifications.show({ message: t("Page verified") });
    },
    onError: (error) => {
      const errorMessage = error["response"]?.data?.message;
      notifications.show({
        message: errorMessage || t("Failed to verify page"),
        color: "red",
      });
    },
  });
}

export function useSubmitForApprovalMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, string>({
    mutationFn: (pageId) => submitForApproval(pageId),
    onSuccess: (_, pageId) => {
      refreshVerification(queryClient, pageId);
      notifications.show({ message: t("Submitted for approval") });
    },
    onError: (error) => {
      const errorMessage = error["response"]?.data?.message;
      notifications.show({
        message: errorMessage || t("Failed to submit for approval"),
        color: "red",
      });
    },
  });
}

export function useRejectApprovalMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, VerificationDecision & { comment?: string }>({
    mutationFn: (data) => rejectApproval(data),
    onSuccess: (_, variables) => {
      refreshVerification(queryClient, variables.pageId);
      notifications.show({ message: t("Approval rejected") });
    },
    onError: (error) => {
      const errorMessage = error["response"]?.data?.message;
      notifications.show({
        message: errorMessage || t("Failed to reject approval"),
        color: "red",
      });
    },
  });
}

export function useMarkObsoleteMutation() {
  const queryClient = useQueryClient();
  const { t } = useTranslation();

  return useMutation<void, Error, string>({
    mutationFn: (pageId) => markObsolete(pageId),
    onSuccess: (_, pageId) => {
      refreshVerification(queryClient, pageId);
      notifications.show({ message: t("Page marked as obsolete") });
    },
    onError: (error) => {
      const errorMessage = error["response"]?.data?.message;
      notifications.show({
        message: errorMessage || t("Failed to mark as obsolete"),
        color: "red",
      });
    },
  });
}

export function useVerificationListQuery(
  params?: IVerificationListParams,
): UseQueryResult<IPagination<IVerificationListItem>, Error> {
  return useQuery({
    queryKey: ["verification-list", params],
    queryFn: () => getVerificationList(params),
    placeholderData: keepPreviousData,
  });
}
