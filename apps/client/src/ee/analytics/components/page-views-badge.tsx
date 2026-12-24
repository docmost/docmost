import { Tooltip, UnstyledButton } from "@mantine/core";
import { IconChartLine } from "@tabler/icons-react";
import { useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { pageAnalyticsAtom } from "@/ee/analytics/atoms/page-analytics-atom";
import { formatCount } from "@/ee/analytics/lib/analytics-format";
import { usePageAnalyticsSummaryQuery } from "@/ee/analytics/queries/analytics-query";

export function PageViewsBadge({ pageId }: { pageId: string }) {
  const { t } = useTranslation();
  const openAnalytics = useSetAtom(pageAnalyticsAtom);
  const { data, isError } = usePageAnalyticsSummaryQuery(pageId);

  if (isError || !data?.viewers) return null;

  return (
    <Tooltip label={t("Open page analytics")} withArrow openDelay={250}>
      <UnstyledButton
        onClick={() => openAnalytics(pageId)}
        c="dimmed"
        fz="sm"
        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
      >
        <IconChartLine size={16} stroke={1.5} aria-hidden />
        {t("{{count}} viewers", {
          count: data.viewers,
          formattedCount: formatCount(data.viewers),
        })}
      </UnstyledButton>
    </Tooltip>
  );
}
