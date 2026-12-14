import {
  Alert,
  Button,
  Checkbox,
  Group,
  ScrollArea,
  Skeleton,
  Stack,
  Text,
} from "@mantine/core";
import { IconAlertCircle, IconFolders } from "@tabler/icons-react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";
import { getConfluenceSpaceBatch } from "../services/confluence-import-service";
import type {
  ConfluenceCredentials,
  ConfluenceSpacePosition,
} from "../types/confluence-import.types";

type Props = {
  credentials: ConfluenceCredentials;
  selectedKeys: string[];
  onToggle: (key: string, checked: boolean) => void;
};

export default function ConfluenceSpacePicker({
  credentials,
  selectedKeys,
  onToggle,
}: Props) {
  const { t } = useTranslation();
  const pickerId = useId();
  const [pageIndex, setPageIndex] = useState(0);
  const {
    data,
    error,
    isPending,
    isFetching,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfiniteQuery({
    queryKey: ["confluence-space-picker", pickerId],
    initialPageParam: { status: "current" } as ConfluenceSpacePosition,
    queryFn: ({ pageParam, signal }) =>
      getConfluenceSpaceBatch(credentials, pageParam, signal),
    getNextPageParam: (page) => page.next,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });
  const page = data?.pages[pageIndex];
  const cachedNext = !!data?.pages[pageIndex + 1]?.spaces.length;
  const pageError = !cachedNext && error;

  async function nextPage() {
    if (cachedNext) {
      setPageIndex(pageIndex + 1);
      return;
    }
    const result = await fetchNextPage({ cancelRefetch: false });
    if (result.data?.pages[pageIndex + 1]?.spaces.length) {
      setPageIndex(pageIndex + 1);
    }
  }

  return (
    <Stack gap="xs">
      {isPending && (
        <Stack gap="xs" role="status" aria-label={t("Loading…")}>
          {["45%", "60%", "35%", "50%"].map((width) => (
            <Group key={width} gap="xs" wrap="nowrap" h={20}>
              <Skeleton height={16} width={16} radius="xs" />
              <Skeleton height={12} width={width} />
            </Group>
          ))}
        </Stack>
      )}
      {page &&
        (page.spaces.length ? (
          <ScrollArea.Autosize
            key={pageIndex}
            mah={240}
            scrollbars="y"
            type="auto"
            offsetScrollbars
          >
            <Stack gap="xs" p={4}>
              {page.spaces.map((space) => (
                <Checkbox
                  key={space.id}
                  label={
                    <>
                      {space.name}{" "}
                      <Text span size="xs" c="dimmed">
                        ({space.key})
                      </Text>
                    </>
                  }
                  checked={selectedKeys.includes(space.key)}
                  onChange={(e) => onToggle(space.key, e.currentTarget.checked)}
                />
              ))}
            </Stack>
          </ScrollArea.Autosize>
        ) : (
          <EmptyState compact icon={IconFolders} title={t("No spaces found")} />
        ))}
      {pageError && (
        <Alert color="red" icon={<IconAlertCircle size={18} />}>
          <Group gap="xs" justify="space-between">
            <Text size="sm">
              {pageError.message || t("Failed to load spaces")}
            </Text>
            <Button
              size="compact-sm"
              variant="default"
              onClick={() => (page ? nextPage() : refetch())}
              loading={isFetching}
            >
              {t("Try again")}
            </Button>
          </Group>
        </Alert>
      )}
      {(pageIndex > 0 || cachedNext || hasNextPage) && (
        <Group gap="xs" justify="flex-end">
          <Button
            size="compact-sm"
            variant="default"
            disabled={pageIndex === 0 || isFetching}
            onClick={() => setPageIndex(pageIndex - 1)}
          >
            {t("Previous")}
          </Button>
          <Button
            size="compact-sm"
            variant="default"
            disabled={(!cachedNext && !hasNextPage) || !!pageError}
            loading={isFetching}
            onClick={nextPage}
          >
            {t("Next")}
          </Button>
        </Group>
      )}
    </Stack>
  );
}
