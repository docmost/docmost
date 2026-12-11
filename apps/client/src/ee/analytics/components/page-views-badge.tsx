import { Text, Tooltip, UnstyledButton } from "@mantine/core";
import { IconChartLine } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useSetAtom } from "jotai";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { pageAnalyticsAtom } from "@/ee/analytics/atoms/page-analytics-atom";
import { usePageAnalyticsSummaryQuery } from "@/ee/analytics/queries/analytics-query";
import { formatCount } from "@/ee/analytics/lib/analytics-format";

type PageViewsBadgeProps = {
  pageId: string;
  readOnly?: boolean;
};

export function PageViewsBadge({ pageId, readOnly }: PageViewsBadgeProps) {
  const { t } = useTranslation();
  const hasAnalytics = useHasFeature(Feature.ANALYTICS);
  const openAnalytics = useSetAtom(pageAnalyticsAtom);
  const enabled = hasAnalytics && !readOnly;
  const { data } = usePageAnalyticsSummaryQuery(enabled ? pageId : undefined);

  if (!enabled || !data || data.viewers === 0) return null;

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
