import { CSSProperties, useState } from "react";
import { useTranslation } from "react-i18next";
import { Group, SimpleGrid, Skeleton, Stack, Text } from "@mantine/core";
import {
  IconClock,
  IconEye,
  IconFileDescription,
  IconPencil,
  IconSpaces,
} from "@tabler/icons-react";
import clsx from "clsx";
import classes from "@/ee/analytics/styles/analytics.module.css";
import {
  IActivitySeriesPoint,
  IActivityTotals,
  IAnalyticsOverview,
} from "@/ee/analytics/types/analytics.types";
import { MetricTabs, Delta } from "@/ee/analytics/components/metric-tabs";
import { AnalyticsCard } from "@/ee/analytics/components/analytics-card";
import { TrendChart } from "@/ee/analytics/components/charts/trend-chart";
import { ActivityHeatmap } from "@/ee/analytics/components/charts/activity-heatmap";
import {
  BarList,
  BarListValueHeader,
} from "@/ee/analytics/components/charts/bar-list";
import { useProfileUrl } from "@/ee/analytics/hooks/use-profile-url";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { buildPageUrl, getPageTitle } from "@/features/page/page.utils";
import { PageListIcon } from "@/components/common/page-list-icon";
import { formatCount } from "@/ee/analytics/lib/analytics-format";
import { AvatarIconType } from "@/features/attachments/types/attachment.types";

type TrendMetric = keyof Pick<
  IActivitySeriesPoint,
  "views" | "viewers" | "edits" | "pagesCreated" | "comments"
>;

type OverviewDashboardProps = {
  data: IAnalyticsOverview | undefined;
  isRefetching: boolean;
  scope: "workspace" | "space";
};

export function OverviewDashboard({
  data,
  isRefetching,
  scope,
}: OverviewDashboardProps) {
  const { t } = useTranslation();
  const getProfileUrl = useProfileUrl();
  const [metric, setMetric] = useState<TrendMetric>("views");

  if (!data) return <OverviewSkeleton />;

  const { totals, previousTotals, period } = data;
  const labels: Record<TrendMetric, string> = {
    views: t("Views"),
    viewers: t("Unique viewers"),
    edits: t("Edits"),
    pagesCreated: t("Pages created"),
    comments: t("Comments"),
  };
  const metrics: TrendMetric[] = [
    "views",
    "viewers",
    "edits",
    "pagesCreated",
    "comments",
  ];
  const isCountMetric = metric !== "views" && metric !== "viewers";
  const totalFor = (source: IActivityTotals | null, key: TrendMetric) =>
    source ? source[key] : null;

  const listCards = [
    <AnalyticsCard
      key="pages"
      title={t("Popular pages")}
      action={<BarListValueHeader>{t("Views")}</BarListValueHeader>}
    >
      <BarList
        emptyIcon={IconFileDescription}
        emptyText={t("No page views in this period")}
        valueLabel={(value) => t("{{count}} views", { count: value })}
        items={data.topPages.map((row) => ({
          key: row.page.id,
          label: getPageTitle(row.page.title, row.page.isBase, t),
          value: row.views,
          href: buildPageUrl(row.page.spaceSlug, row.page.slugId, row.page.title),
          title:
            scope === "workspace"
              ? `${getPageTitle(row.page.title, row.page.isBase, t)} · ${row.page.spaceName ?? ""}`
              : undefined,
          icon: <PageListIcon icon={row.page.icon} isBase={row.page.isBase} />,
        }))}
      />
    </AnalyticsCard>,
    scope === "workspace" && (
      <AnalyticsCard
        key="spaces"
        title={t("Popular spaces")}
        action={<BarListValueHeader>{t("Views")}</BarListValueHeader>}
      >
        <BarList
          emptyIcon={IconSpaces}
          emptyText={t("No space views in this period")}
          valueLabel={(value) => t("{{count}} views", { count: value })}
          items={data.topSpaces.map((row) => ({
            key: row.space.id,
            label: row.space.name || row.space.slug,
            value: row.views,
            href: `/s/${row.space.slug}`,
            icon: (
              <CustomAvatar
                name={row.space.name || row.space.slug}
                avatarUrl={row.space.logo}
                type={AvatarIconType.SPACE_ICON}
                size={18}
                radius="sm"
              />
            ),
          }))}
        />
      </AnalyticsCard>
    ),
    <AnalyticsCard
      key="readers"
      title={t("Top readers")}
      action={<BarListValueHeader>{t("Views")}</BarListValueHeader>}
    >
      <BarList
        emptyIcon={IconEye}
        emptyText={t("No member views in this period")}
        valueLabel={(value) => t("{{count}} views", { count: value })}
        items={data.topViewers.map((row) => ({
          key: row.user.id,
          label: row.user.name || row.user.email,
          href: getProfileUrl(row.user),
          value: row.views,
          icon: (
            <CustomAvatar
              name={row.user.name || row.user.email}
              avatarUrl={row.user.avatarUrl}
              size={20}
            />
          ),
        }))}
      />
    </AnalyticsCard>,
    <AnalyticsCard
      key="contributors"
      title={t("Top contributors")}
      action={<BarListValueHeader>{t("Edits")}</BarListValueHeader>}
    >
      <BarList
        emptyIcon={IconPencil}
        emptyText={t("No edits in this period")}
        valueLabel={(value) => t("{{count}} edits", { count: value })}
        items={data.topContributors.map((row) => ({
          key: row.user.id,
          label: row.user.name || row.user.email,
          href: getProfileUrl(row.user),
          value: row.edits,
          icon: (
            <CustomAvatar
              name={row.user.name || row.user.email}
              avatarUrl={row.user.avatarUrl}
              size={20}
            />
          ),
        }))}
      />
    </AnalyticsCard>,
  ].filter(Boolean);

  const showPublic =
    totals.anonymousViews > 0 || (previousTotals?.anonymousViews ?? 0) > 0;

  return (
    <Stack
      gap="md"
      className={clsx(isRefetching ? classes.refetching : classes.settled)}
      aria-busy={isRefetching}
    >
      <AnalyticsCard bodyless>
        <MetricTabs<TrendMetric>
          ariaLabel={t("Metric to chart")}
          value={metric}
          onChange={setMetric}
          items={metrics.map((key) => ({
            key,
            label: labels[key],
            value: totals[key],
            previous: totalFor(previousTotals, key),
          }))}
        />
        <div className={classes.cardBody}>
          <Group justify="space-between" mb="xs" gap="xs">
            <div className={classes.legend}>
              <span className={classes.legendItem}>
                <span
                  className={classes.legendSwatch}
                  style={{ background: "var(--analytics-series-1)" }}
                />
                {labels[metric]}
              </span>
              {data.previousSeries && (
                <span className={classes.legendItem}>
                  <span
                    className={classes.legendSwatch}
                    style={{ background: "var(--analytics-muted)" }}
                  />
                  {t("Previous period")}
                </span>
              )}
            </div>
            <Text size="xs" c="dimmed">
              {period.interval === "week" ? t("Weekly") : t("Daily")}
            </Text>
          </Group>
          <TrendChart
            ariaLabel={t("{{metric}} over time", { metric: labels[metric] })}
            buckets={data.series.map((point) => point.bucket)}
            interval={period.interval}
            series={[
              ...(data.previousSeries
                ? [
                    {
                      key: "previous",
                      label: t("Previous period"),
                      color: "var(--analytics-muted)",
                      kind: "comparison" as const,
                      values: data.previousSeries.map((point) => point[metric]),
                      buckets: data.previousSeries.map((point) => point.bucket),
                    },
                  ]
                : []),
              {
                key: metric,
                label: labels[metric],
                color: "var(--analytics-series-1)",
                kind: isCountMetric ? ("bar" as const) : ("area" as const),
                values: data.series.map((point) => point[metric]),
              },
            ]}
          />
        </div>
      </AnalyticsCard>

      <SimpleGrid cols={{ base: 1, xs: 2, sm: showPublic ? 3 : 2 }} spacing="md">
        <AnalyticsCard>
          <Text size="xs" c="dimmed">
            {t("Active members")}
          </Text>
          <Group gap={6} align="baseline" mt={4} wrap="nowrap">
            <Text className={classes.metricValue}>
              {formatCount(totals.activeMembers)}
            </Text>
            {data.memberCount !== null && (
              <Text size="sm" c="dimmed">
                {t("of {{count}}", { count: data.memberCount })}
              </Text>
            )}
          </Group>
          <Delta
            current={totals.activeMembers}
            previous={previousTotals?.activeMembers}
          />
        </AnalyticsCard>
        <AnalyticsCard>
          <Text size="xs" c="dimmed">
            {t("Pages viewed")}
          </Text>
          <Text className={classes.metricValue} mt={4}>
            {formatCount(totals.pages)}
          </Text>
          <Delta current={totals.pages} previous={previousTotals?.pages} />
        </AnalyticsCard>
        {showPublic && (
          <AnalyticsCard>
            <Text size="xs" c="dimmed">
              {t("Public views")}
            </Text>
            <Text className={classes.metricValue} mt={4}>
              {formatCount(totals.anonymousViews)}
            </Text>
            <Delta
              current={totals.anonymousViews}
              previous={previousTotals?.anonymousViews}
            />
          </AnalyticsCard>
        )}
      </SimpleGrid>

      <SimpleGrid
        cols={{ base: 1, sm: 2, lg: listCards.length === 3 ? 3 : 2 }}
        spacing="md"
      >
        {listCards}
      </SimpleGrid>

      <AnalyticsCard
        title={t("Views by day and hour")}
        action={
          <Group gap={4} wrap="nowrap">
            <IconClock size={14} stroke={1.5} aria-hidden />
            <Text size="xs" c="dimmed">
              {period.timezone}
            </Text>
          </Group>
        }
      >
        <ActivityHeatmap cells={data.heatmap} />
      </AnalyticsCard>
    </Stack>
  );
}

function OverviewSkeleton() {
  const { t } = useTranslation();
  return (
    <Stack gap="md" role="status" aria-busy aria-label={t("Loading")}>
      <AnalyticsCard bodyless>
        <div
          className={classes.metricTabs}
          style={{ "--metric-count": 5 } as CSSProperties}
        >
          {Array.from({ length: 5 }, (_, index) => (
            <div key={index} className={classes.metricStatic}>
              <Skeleton height={10} width="60%" />
              <Skeleton height={22} width="45%" mt={6} />
              <Skeleton height={10} width="30%" mt={6} />
            </div>
          ))}
        </div>
        <div className={classes.cardBody}>
          <Skeleton height={14} width={160} mb="sm" />
          <Skeleton height={220} />
        </div>
      </AnalyticsCard>
      <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="md">
        {Array.from({ length: 2 }, (_, index) => (
          <AnalyticsCard key={index}>
            <Skeleton height={10} width="50%" />
            <Skeleton height={22} width="35%" mt={8} />
          </AnalyticsCard>
        ))}
      </SimpleGrid>
      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        {Array.from({ length: 2 }, (_, index) => (
          <AnalyticsCard key={index}>
            <Skeleton height={12} width={120} mb="md" />
            {Array.from({ length: 5 }, (_, row) => (
              <Skeleton key={row} height={24} mb={8} width={`${90 - row * 12}%`} />
            ))}
          </AnalyticsCard>
        ))}
      </SimpleGrid>
    </Stack>
  );
}
