import { Text, Tooltip, UnstyledButton } from "@mantine/core";
import { IconChartLine } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useSetAtom } from "jotai";
import { pageAnalyticsAtom } from "@/ee/analytics/atoms/page-analytics-atom";
import { usePageAnalyticsSummaryQuery } from "@/ee/analytics/queries/analytics-query";
import { formatCount } from "@/ee/analytics/lib/analytics-format";

type PageViewsBadgeProps = {
  pageId: string;
  canView: boolean;
};

export function PageViewsBadge({ pageId, canView }: PageViewsBadgeProps) {
  const { t } = useTranslation();
  const openAnalytics = useSetAtom(pageAnalyticsAtom);
  const { data } = usePageAnalyticsSummaryQuery(canView ? pageId : undefined);

  if (!canView || !data || data.viewers === 0) return null;

  const label = t("{{count}} people viewed", {
    count: data.viewers,
    formattedCount: formatCount(data.viewers),
  });

  return (
    <Tooltip label={t("Open page analytics")} withArrow openDelay={250}>
      <UnstyledButton
        onClick={() => openAnalytics(pageId)}
        aria-label={label}
        style={{ display: "inline-flex", alignItems: "center", gap: 4 }}
      >
        <IconChartLine size={16} stroke={1.5} color="var(--mantine-color-dimmed)" />
        <Text size="sm" c="dimmed">
          {label}
        </Text>
      </UnstyledButton>
    </Tooltip>
  );
}
