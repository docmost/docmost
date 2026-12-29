import { Tooltip, UnstyledButton } from "@mantine/core";
import { useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { IconChartTrendingUp } from "@/components/icons/icon-chart-trending-up";
import { pageAnalyticsAtom } from "@/ee/analytics/atoms/page-analytics-atom";
import { formatCount } from "@/ee/analytics/lib/analytics-format";
import { usePageAnalyticsSummaryQuery } from "@/ee/analytics/queries/analytics-query";

export function PageViewsBadge({ pageId }: { pageId: string }) {
  const { t } = useTranslation();
  const openAnalytics = useSetAtom(pageAnalyticsAtom);
  const { data, isError } = usePageAnalyticsSummaryQuery(pageId);

  if (isError || !data?.viewers) return null;

  const formattedCount = formatCount(data.viewers);
  const viewerLabel = t("{{count}} viewers", {
    count: data.viewers,
    formattedCount,
  });

  return (
    <Tooltip label={t("Unique viewers")} withArrow openDelay={250}>
      <UnstyledButton
        data-page-views
        aria-label={`${viewerLabel}. ${t("Open page analytics")}`}
        onClick={() => openAnalytics(pageId)}
        c="dimmed"
        fz="sm"
        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
      >
        <IconChartTrendingUp size={16} stroke={1.5} aria-hidden />
        {formattedCount}
      </UnstyledButton>
    </Tooltip>
  );
}
