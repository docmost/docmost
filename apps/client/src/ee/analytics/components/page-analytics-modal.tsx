import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAtom } from "jotai";
import {
  Button,
  Group,
  Modal,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
} from "@mantine/core";
import { useLocalStorage, useMediaQuery } from "@mantine/hooks";
import { IconEye, IconHistory, IconSearch } from "@tabler/icons-react";
import clsx from "clsx";
import classes from "@/ee/analytics/styles/analytics.module.css";
import { pageAnalyticsAtom } from "@/ee/analytics/atoms/page-analytics-atom";
import { usePageAnalyticsQuery } from "@/ee/analytics/queries/analytics-query";
import {
  AnalyticsPeriodDays,
  IPageAnalytics,
} from "@/ee/analytics/types/analytics.types";
import { PeriodControl } from "@/ee/analytics/components/period-control";
import { MetricTabs } from "@/ee/analytics/components/metric-tabs";
import { AnalyticsCard } from "@/ee/analytics/components/analytics-card";
import { UserName } from "@/ee/analytics/components/user-name";
import { TrendChart } from "@/ee/analytics/components/charts/trend-chart";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { ModalTitle } from "@/components/ui/modal-title";
import { SearchInput } from "@/components/ui/search-input";
import { shortTimeAgo } from "@/lib/time";
import {
  browserTimezone,
  formatDate,
} from "@/ee/analytics/lib/analytics-format";

type PageAnalyticsModalProps = {
  pageTitle?: string | null;
};

export default function PageAnalyticsModal({
  pageTitle,
}: PageAnalyticsModalProps) {
  const { t } = useTranslation();
  const [pageId, setPageId] = useAtom(pageAnalyticsAtom);
  const isMobile = useMediaQuery("(max-width: 800px)");
  const isCompact = useMediaQuery("(max-height: 1000px)");
  const isShort = useMediaQuery("(max-height: 820px)");
  const visibleRows = isCompact ? 4 : 6;
  const chartHeight = isShort ? 120 : isCompact ? 160 : 200;
  const [days, setDays] = useLocalStorage<AnalyticsPeriodDays>({
    key: "analytics-period",
    defaultValue: 30,
    getInitialValueInEffect: false,
  });
  const period = useMemo(
    () => ({ days, timezone: browserTimezone() }),
    [days],
  );
  const { data, isPlaceholderData } = usePageAnalyticsQuery(
    pageId ?? undefined,
    period,
  );

  return (
    <Modal.Root
      opened={!!pageId}
      onClose={() => setPageId(null)}
      size={980}
      fullScreen={isMobile}
      aria-label={t("Page analytics")}
    >
      <Modal.Overlay />
      <Modal.Content className={clsx(classes.root, classes.pageModal)}>
        <Modal.Header>
          <Modal.Title style={{ minWidth: 0 }}>
            <ModalTitle
              caption={
                pageTitle && (
                  <Text inherit truncate>
                    {pageTitle}
                  </Text>
                )
              }
            >
              {t("Page analytics")}
            </ModalTitle>
          </Modal.Title>
          <Group gap="sm" wrap="nowrap">
            <PeriodControl value={days} onChange={setDays} />
            <Modal.CloseButton aria-label={t("Close")} />
          </Group>
        </Modal.Header>
        <Modal.Body>
          {data ? (
            <PageAnalyticsBody
              data={data}
              isRefetching={isPlaceholderData}
              visibleRows={visibleRows}
              chartHeight={chartHeight}
            />
          ) : (
            <PageAnalyticsSkeleton chartHeight={chartHeight} />
          )}
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}

function PageAnalyticsBody({
  data,
  isRefetching,
  visibleRows,
  chartHeight,
}: {
  data: IPageAnalytics;
  isRefetching: boolean;
  visibleRows: number;
  chartHeight: number;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [showAllViewers, setShowAllViewers] = useState(false);
  const [showAllContributors, setShowAllContributors] = useState(false);
  const { totals, previousTotals, period } = data;

  const viewers = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return data.viewers.filter(
      (viewer) =>
        !needle ||
        viewer.user.name?.toLowerCase().includes(needle) ||
        viewer.user.email.toLowerCase().includes(needle),
    );
  }, [data.viewers, search]);

  const visibleViewers =
    search || showAllViewers ? viewers : viewers.slice(0, visibleRows);
  const visibleContributors = showAllContributors
    ? data.contributors
    : data.contributors.slice(0, visibleRows);

  const metrics = [
    {
      key: "views",
      label: t("Views"),
      value: totals.views,
      previous: previousTotals?.views,
    },
    {
      key: "viewers",
      label: t("Unique viewers"),
      value: totals.viewers,
      previous: previousTotals?.viewers,
    },
    ...(totals.anonymousViews > 0 || (previousTotals?.anonymousViews ?? 0) > 0
      ? [
          {
            key: "public",
            label: t("Public views"),
            value: totals.anonymousViews,
            previous: previousTotals?.anonymousViews,
          },
        ]
      : []),
  ];

  return (
    <Stack
      gap="sm"
      className={clsx(isRefetching ? classes.refetching : classes.settled)}
      aria-busy={isRefetching}
    >
      <AnalyticsCard bodyless>
        <MetricTabs ariaLabel={t("Page metrics")} items={metrics} />
        <div className={classes.cardBody}>
          <div className={classes.legend} style={{ marginBottom: 8 }}>
            <span className={classes.legendItem}>
              <span
                className={classes.legendSwatch}
                style={{ background: "var(--analytics-series-1)" }}
              />
              {t("Views")}
            </span>
            <span className={classes.legendItem}>
              <span
                className={classes.legendSwatch}
                style={{ background: "var(--analytics-series-2)" }}
              />
              {t("Unique viewers")}
            </span>
          </div>
          <TrendChart
            ariaLabel={t("Views and unique viewers over time")}
            height={chartHeight}
            buckets={data.series.map((point) => point.bucket)}
            interval={period.interval}
            series={[
              {
                key: "views",
                label: t("Views"),
                color: "var(--analytics-series-1)",
                kind: "area",
                values: data.series.map((point) => point.views),
              },
              {
                key: "viewers",
                label: t("Unique viewers"),
                color: "var(--analytics-series-2)",
                kind: "line",
                values: data.series.map((point) => point.viewers),
              },
            ]}
          />
        </div>
      </AnalyticsCard>

      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        <AnalyticsCard
          title={t("Viewers")}
          action={
            <Text size="xs" c="dimmed">
              {t("Members only")}
            </Text>
          }
        >
          {data.viewers.length > visibleRows && (
            <SearchInput
              mb="sm"
              placeholder={t("Search viewers")}
              aria-label={t("Search viewers")}
              value={search}
              onChange={(event) => setSearch(event.currentTarget.value)}
            />
          )}
          {viewers.length === 0 ? (
            <EmptyState
              compact
              icon={search ? IconSearch : IconEye}
              title={
                search
                  ? t("No viewers match your search")
                  : t("No members viewed this page in this period")
              }
            />
          ) : (
            <Stack gap={10}>
              {visibleViewers.map((viewer) => (
                  <Group key={viewer.user.id} gap="sm" wrap="nowrap">
                    <CustomAvatar
                      name={viewer.user.name || viewer.user.email}
                      avatarUrl={viewer.user.avatarUrl}
                      size={28}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <UserName user={viewer.user} />
                      <Text size="xs" c="dimmed">
                        {t("{{count}} views", { count: viewer.views })}
                      </Text>
                    </div>
                    <Text
                      size="xs"
                      c="dimmed"
                      className={classes.numeric}
                      title={formatDate(viewer.lastViewedAt)}
                    >
                      {shortTimeAgo(new Date(viewer.lastViewedAt))}
                    </Text>
                  </Group>
              ))}
            </Stack>
          )}
          {!search && viewers.length > visibleRows && (
            <Button
              variant="subtle"
              color="gray"
              size="compact-sm"
              mt="sm"
              onClick={() => setShowAllViewers((value) => !value)}
            >
              {showAllViewers ? t("Show less") : t("Show all")}
            </Button>
          )}
        </AnalyticsCard>

        <AnalyticsCard title={t("Contributors")}>
          {data.creator && (
            <Group gap="sm" wrap="nowrap" mb="md">
              <CustomAvatar
                name={data.creator.name || data.creator.email}
                avatarUrl={data.creator.avatarUrl}
                size={28}
              />
              <div style={{ minWidth: 0 }}>
                <UserName user={data.creator} />
                <Text size="xs" c="dimmed">
                  {t("Created {{date}}", { date: formatDate(data.createdAt) })}
                </Text>
              </div>
            </Group>
          )}
          {data.contributors.length === 0 ? (
            <EmptyState compact icon={IconHistory} title={t("No saved versions yet")} />
          ) : (
            <Stack gap={10}>
              {visibleContributors.map((contributor) => (
                  <Group key={contributor.user.id} gap="sm" wrap="nowrap">
                    <CustomAvatar
                      name={contributor.user.name || contributor.user.email}
                      avatarUrl={contributor.user.avatarUrl}
                      size={28}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <UserName user={contributor.user} />
                      <Text size="xs" c="dimmed">
                        {t("{{count}} edits", { count: contributor.edits })}
                      </Text>
                    </div>
                    <Text
                      size="xs"
                      c="dimmed"
                      className={classes.numeric}
                      title={formatDate(contributor.lastEditedAt)}
                    >
                      {shortTimeAgo(new Date(contributor.lastEditedAt))}
                    </Text>
                  </Group>
              ))}
            </Stack>
          )}
          {data.contributors.length > visibleRows && (
            <Button
              variant="subtle"
              color="gray"
              size="compact-sm"
              mt="sm"
              onClick={() => setShowAllContributors((value) => !value)}
            >
              {showAllContributors ? t("Show less") : t("Show all")}
            </Button>
          )}
        </AnalyticsCard>
      </SimpleGrid>

    </Stack>
  );
}

function PageAnalyticsSkeleton({ chartHeight }: { chartHeight: number }) {
  const { t } = useTranslation();
  return (
    <Stack gap="sm" role="status" aria-busy aria-label={t("Loading")}>
      <AnalyticsCard>
        <Group gap="xl">
          {Array.from({ length: 2 }, (_, index) => (
            <Stack key={index} gap={6}>
              <Skeleton height={10} width={80} />
              <Skeleton height={22} width={60} />
            </Stack>
          ))}
        </Group>
        <Skeleton height={chartHeight} mt="md" />
      </AnalyticsCard>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        {Array.from({ length: 2 }, (_, index) => (
          <AnalyticsCard key={index}>
            <Skeleton height={12} width={100} mb="md" />
            {Array.from({ length: 4 }, (_, row) => (
              <Group key={row} gap="sm" mb="sm">
                <Skeleton circle height={28} />
                <Skeleton height={12} width={`${60 - row * 8}%`} />
              </Group>
            ))}
          </AnalyticsCard>
        ))}
      </SimpleGrid>
    </Stack>
  );
}
