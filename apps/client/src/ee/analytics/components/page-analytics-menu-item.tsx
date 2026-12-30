import { Menu, Tooltip } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { useSetAtom } from "jotai";
import { IconChartTrendingUp } from "@/components/icons/icon-chart-trending-up";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { Feature } from "@/ee/features";
import { pageAnalyticsAtom } from "@/ee/analytics/atoms/page-analytics-atom";

type PageAnalyticsMenuItemProps = {
  pageId: string | undefined;
  canView: boolean;
};

export function PageAnalyticsMenuItem({
  pageId,
  canView,
}: PageAnalyticsMenuItemProps) {
  const { t } = useTranslation();
  const hasAnalytics = useHasFeature(Feature.ANALYTICS);
  const upgradeLabel = useUpgradeLabel();
  const openAnalytics = useSetAtom(pageAnalyticsAtom);

  const menuItem = (
    <Menu.Item
      disabled={!hasAnalytics}
      leftSection={<IconChartTrendingUp size={16} />}
      onClick={hasAnalytics && pageId ? () => openAnalytics(pageId) : undefined}
    >
      {t("Page analytics")}
    </Menu.Item>
  );

  if (!hasAnalytics) {
    return (
      <Tooltip label={upgradeLabel} position="left" withinPortal={false}>
        <div>{menuItem}</div>
      </Tooltip>
    );
  }

  if (!canView) return null;

  return menuItem;
}
