import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router-dom";
import { useAtomValue } from "jotai";
import { Anchor, Group, Tabs } from "@mantine/core";
import { IconChartTrendingUp } from "@/components/icons/icon-chart-trending-up";
import SettingsTitle from "@/components/settings/settings-title";
import { DocumentTitle } from "@/components/ui/document-title";
import { EmptyState } from "@/components/ui/empty-state";
import useUserRole from "@/hooks/use-user-role";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import { UpgradeAlert } from "@/ee/components/upgrade-alert";
import classes from "@/ee/analytics/styles/analytics.module.css";
import {
  useWorkspaceOverviewQuery,
  useWorkspacePagesQuery,
  useWorkspaceSearchesQuery,
  useWorkspaceSpacesQuery,
} from "@/ee/analytics/queries/analytics-query";
import { useAnalyticsDisabled } from "@/ee/analytics/hooks/use-analytics-disabled";
import { useDashboardAnalyticsPeriod } from "@/ee/analytics/hooks/use-analytics-period";
import { PeriodControl } from "@/ee/analytics/components/period-control";
import { ReportPanel } from "@/ee/analytics/components/report-content";
import { OverviewDashboard } from "@/ee/analytics/components/overview-dashboard";
import { PagesTable } from "@/ee/analytics/components/pages-table";
import { SpacesTable } from "@/ee/analytics/components/spaces-table";
import { MembersTable } from "@/ee/analytics/components/members-table";
import { SearchesPanel } from "@/ee/analytics/components/searches-panel";

const TABS = ["overview", "pages", "spaces", "members", "search"] as const;
type AnalyticsTab = (typeof TABS)[number];

export default function WorkspaceAnalytics() {
  const { t } = useTranslation();
  const { isAdmin } = useUserRole();
  const hasWorkspaceAnalytics = useHasFeature(Feature.WORKSPACE_ANALYTICS);
  const analyticsDisabled = useAnalyticsDisabled();
  const entitlements = useAtomValue(entitlementAtom);

  if (!isAdmin) return null;

  return (
    <div className={classes.root}>
      <DocumentTitle title={t("Analytics")} />
      <SettingsTitle title={t("Analytics")} />

      {entitlements === null ? null : !hasWorkspaceAnalytics ? (
        <UpgradeAlert
          message={t("Workspace analytics requires Docmost Enterprise.")}
        />
      ) : analyticsDisabled ? (
        <EmptyState
          icon={IconChartTrendingUp}
          title={t("Analytics is disabled in this workspace")}
          action={
            <Anchor component={Link} to="/settings/workspace" size="sm">
              {t("Workspace settings")}
            </Anchor>
          }
        />
      ) : (
        <WorkspaceDashboard />
      )}
    </div>
  );
}

function WorkspaceDashboard() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { period, control } = useDashboardAnalyticsPeriod();

  const requested = searchParams.get("tab") as AnalyticsTab | null;
  const tab: AnalyticsTab = TABS.includes(requested) ? requested : "overview";

  const overview = useWorkspaceOverviewQuery(period, tab === "overview");
  const pages = useWorkspacePagesQuery(period, tab === "pages");
  const spaces = useWorkspaceSpacesQuery(period, tab === "spaces");
  const searches = useWorkspaceSearchesQuery(period, tab === "search");

  const handleTabChange = (value: string | null) => {
    setSearchParams(value && value !== "overview" ? { tab: value } : {}, {
      replace: true,
    });
  };

  return (
    <Tabs value={tab} onChange={handleTabChange} keepMounted={false}>
      <Group justify="flex-end" align="center" gap="sm" wrap="wrap">
        <Tabs.List style={{ flex: "1 1 auto" }}>
          <Tabs.Tab value="overview">{t("Overview")}</Tabs.Tab>
          <Tabs.Tab value="pages">{t("Pages")}</Tabs.Tab>
          <Tabs.Tab value="spaces">{t("Spaces")}</Tabs.Tab>
          <Tabs.Tab value="members">{t("Members")}</Tabs.Tab>
          <Tabs.Tab value="search">{t("Search")}</Tabs.Tab>
        </Tabs.List>
        <PeriodControl {...control} />
      </Group>

      <ReportPanel value="overview" query={overview}>
        <OverviewDashboard
          data={overview.data}
          isRefetching={overview.isPlaceholderData}
          scope="workspace"
        />
      </ReportPanel>
      <ReportPanel value="pages" query={pages}>
        <PagesTable
          data={pages.data}
          isRefetching={pages.isPlaceholderData}
          scope="workspace"
          // exportName="page-analytics"
        />
      </ReportPanel>
      <ReportPanel value="spaces" query={spaces}>
        <SpacesTable
          data={spaces.data}
          isRefetching={spaces.isPlaceholderData}
        />
      </ReportPanel>
      <Tabs.Panel value="members" pt="md">
        <MembersTable period={period} scope="workspace" />
      </Tabs.Panel>
      <ReportPanel value="search" query={searches}>
        <SearchesPanel
          data={searches.data}
          isRefetching={searches.isPlaceholderData}
        />
      </ReportPanel>
    </Tabs>
  );
}
