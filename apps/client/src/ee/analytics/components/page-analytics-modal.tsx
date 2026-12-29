import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAtom } from "jotai";
import {
  Button,
  Center,
  Group,
  Loader,
  Modal,
  rem,
  ScrollArea,
  Skeleton,
  Stack,
  Text,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { IconEye } from "@tabler/icons-react";
import clsx from "clsx";
import classes from "@/ee/analytics/styles/analytics.module.css";
import { pageAnalyticsAtom } from "@/ee/analytics/atoms/page-analytics-atom";
import {
  usePageAnalyticsQuery,
  usePageViewersQuery,
} from "@/ee/analytics/queries/analytics-query";
import { IPageAnalytics } from "@/ee/analytics/types/analytics.types";
import { usePageAnalyticsPeriod } from "@/ee/analytics/hooks/use-analytics-period";
import { PeriodControl } from "@/ee/analytics/components/period-control";
import { ReportContent } from "@/ee/analytics/components/report-content";
import { MetricTabs } from "@/ee/analytics/components/metric-tabs";
import { AnalyticsCard } from "@/ee/analytics/components/analytics-card";
import { UserName } from "@/ee/analytics/components/user-name";
import { TrendChart } from "@/ee/analytics/components/charts/trend-chart";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { ModalTitle } from "@/components/ui/modal-title";
import { shortTimeAgo } from "@/lib/time";
import { formatDate } from "@/ee/analytics/lib/analytics-format";

const VISIBLE_VIEWERS = 5;
const VIEWER_ROW_HEIGHT = 38;
const VIEWER_ROW_GAP = 8;
const VIEWERS_HEIGHT =
  VISIBLE_VIEWERS * VIEWER_ROW_HEIGHT + (VISIBLE_VIEWERS - 1) * VIEWER_ROW_GAP;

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
  const chartHeight = isShort ? 120 : isCompact ? 160 : 200;
  const { period, control } = usePageAnalyticsPeriod();
  const report = usePageAnalyticsQuery(pageId ?? undefined, period);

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
            <PeriodControl {...control} />
            <Modal.CloseButton aria-label={t("Close")} />
          </Group>
        </Modal.Header>
        <Modal.Body className={classes.pageModalBody}>
          <ReportContent query={report}>
            {report.data ? (
              <PageAnalyticsBody
                pageId={pageId}
                data={report.data}
                isRefetching={report.isPlaceholderData}
                chartHeight={chartHeight}
              />
            ) : (
              <PageAnalyticsSkeleton chartHeight={chartHeight} />
            )}
          </ReportContent>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}

function PageAnalyticsBody({
  pageId,
  data,
  isRefetching,
  chartHeight,
}: {
  pageId: string;
  data: IPageAnalytics;
  isRefetching: boolean;
  chartHeight: number;
}) {
  const { t } = useTranslation();
  const { totals, previousTotals, period } = data;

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
  ];

  return (
    <Stack
      gap="sm"
      className={clsx(
        classes.pageReport,
        isRefetching ? classes.refetching : classes.settled,
      )}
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

      <PageViewers
        key={`${pageId}:${period.days}:${period.timezone}:${period.to}`}
        pageId={pageId}
        period={period}
        firstPage={data.viewers}
        total={totals.viewers}
      />
    </Stack>
  );
}

function PageViewers({
  pageId,
  period,
  firstPage,
  total,
}: {
  pageId: string;
  period: IPageAnalytics["period"];
  firstPage: IPageAnalytics["viewers"];
  total: number;
}) {
  const { t, i18n } = useTranslation();
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = usePageViewersQuery(pageId, period, firstPage);
  const viewers = useMemo(
    () => data.pages.flatMap((page) => page.items),
    [data.pages],
  );
  const [scrollable, setScrollable] = useState(false);
  const canLoadMore =
    hasNextPage && !isFetchingNextPage && !isFetchNextPageError;
  const viewportRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || !canLoadMore) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void fetchNextPage({ cancelRefetch: false });
        }
      },
      { root: viewportRef.current, rootMargin: "0px 0px 80px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [canLoadMore, fetchNextPage, data.pages.length]);

  return (
    <AnalyticsCard
      className={classes.viewerCard}
      title={t("Top viewers")}
      action={
        total > firstPage.limit && (
          <Text
            size="xs"
            c="dimmed"
            className={classes.numeric}
            aria-live="polite"
          >
            {t("{{current}} of {{total}}", {
              current: viewers.length.toLocaleString(i18n.language),
              total: total.toLocaleString(i18n.language),
            })}
          </Text>
        )
      }
    >
      {viewers.length === 0 && !hasNextPage ? (
        <EmptyState
          compact
          icon={IconEye}
          title={total ? t("No users found") : t("No viewers")}
        />
      ) : (
        <ScrollArea.Autosize
          viewportRef={viewportRef}
          mah={`var(--viewer-max-height, ${rem(VIEWERS_HEIGHT)})`}
          onOverflowChange={setScrollable}
          scrollbars="y"
          offsetScrollbars="present"
          scrollbarSize={6}
          type="auto"
          viewportProps={
            scrollable
              ? { role: "region", "aria-label": t("Top viewers"), tabIndex: 0 }
              : undefined
          }
        >
          <Stack gap={VIEWER_ROW_GAP} pe={scrollable ? 8 : 0}>
            {viewers.map((viewer) => (
              <Group
                key={viewer.user.id}
                gap="sm"
                wrap="nowrap"
                mih={VIEWER_ROW_HEIGHT}
              >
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
          {hasNextPage && <div ref={sentinelRef} style={{ height: 1 }} />}
          {isFetchingNextPage && (
            <Center py="xs" role="status" aria-label={t("Loading")}>
              <Loader size="xs" />
            </Center>
          )}
          {isFetchNextPageError && (
            <Group justify="center" gap="xs" py="xs">
              <Text size="sm" c="dimmed" role="alert">
                {t("Could not load viewers")}
              </Text>
              <Button
                size="compact-sm"
                variant="default"
                onClick={() => fetchNextPage()}
              >
                {t("Try again")}
              </Button>
            </Group>
          )}
        </ScrollArea.Autosize>
      )}
    </AnalyticsCard>
  );
}

function ViewerRowsSkeleton() {
  const { t } = useTranslation();
  return (
    <Stack
      gap={VIEWER_ROW_GAP}
      role="status"
      aria-busy
      aria-label={t("Loading")}
    >
      {Array.from({ length: VISIBLE_VIEWERS }, (_, row) => (
        <Group key={row} gap="sm" h={VIEWER_ROW_HEIGHT}>
          <Skeleton circle height={28} />
          <Skeleton height={12} width={130 + (row % 3) * 24} />
        </Group>
      ))}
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
      <AnalyticsCard>
        <Skeleton height={12} width={100} mb="md" />
        <ViewerRowsSkeleton />
      </AnalyticsCard>
    </Stack>
  );
}
