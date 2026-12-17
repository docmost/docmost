import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { useParams, useSearchParams } from "react-router-dom";
import { useAtomValue } from "jotai";
import { Box, Container, Group, Tabs, Text, Title } from "@mantine/core";
import { useLocalStorage } from "@mantine/hooks";
import { IconChartLine } from "@tabler/icons-react";
import { EmptyState } from "@/components/ui/empty-state";
import { useAnalyticsDisabled } from "@/ee/analytics/hooks/use-analytics-disabled";
import { DocumentTitle } from "@/components/ui/document-title";
import { useGetSpaceBySlugQuery } from "@/features/space/queries/space-query";
import { useSpaceAbility } from "@/features/space/permissions/use-space-ability";
import {
  SpaceCaslAction,
  SpaceCaslSubject,
} from "@/features/space/permissions/permissions.type";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { entitlementAtom } from "@/ee/entitlement/entitlement-atom";
import { Feature } from "@/ee/features";
import { UpgradeAlert } from "@/ee/components/upgrade-alert";
import classes from "@/ee/analytics/styles/analytics.module.css";
import { AnalyticsPeriodDays } from "@/ee/analytics/types/analytics.types";
import { browserTimezone } from "@/ee/analytics/lib/analytics-format";
import {
  useSpaceOverviewQuery,
  useSpacePagesQuery,
} from "@/ee/analytics/queries/analytics-query";
import { PeriodControl } from "@/ee/analytics/components/period-control";
import { OverviewDashboard } from "@/ee/analytics/components/overview-dashboard";
import { PagesTable } from "@/ee/analytics/components/pages-table";
import { MembersTable } from "@/ee/analytics/components/members-table";

const TABS = ["overview", "pages", "members"];

export default function SpaceAnalytics() {
  const { t } = useTranslation();
  const { spaceSlug } = useParams();
  const { data: space } = useGetSpaceBySlugQuery(spaceSlug);
  const spaceAbility = useSpaceAbility(space?.membership?.permissions);
  const hasAnalytics = useHasFeature(Feature.ANALYTICS);
  const entitlements = useAtomValue(entitlementAtom);
  const [searchParams, setSearchParams] = useSearchParams();
  const [days, setDays] = useLocalStorage<AnalyticsPeriodDays>({
    key: "analytics-period",
    defaultValue: 30,
    getInitialValueInEffect: false,
  });

  const requested = searchParams.get("tab") ?? "";
  const tab = TABS.includes(requested) ? requested : "overview";
  const canManage = spaceAbility.can(
    SpaceCaslAction.Manage,
    SpaceCaslSubject.Settings,
  );
  const workspaceDisabled = useAnalyticsDisabled();
  const analyticsDisabled =
    workspaceDisabled || space?.settings?.analytics?.disabled === true;
  const spaceId =
    space && canManage && hasAnalytics && !analyticsDisabled
      ? space.id
      : undefined;
  const period = useMemo(() => ({ days, timezone: browserTimezone() }), [days]);

  const overview = useSpaceOverviewQuery(
    tab === "overview" ? spaceId : undefined,
    period,
  );
  const pages = useSpacePagesQuery(tab === "pages" ? spaceId : undefined, period);

  if (!space || !canManage) return null;

  const handleTabChange = (value: string | null) => {
    setSearchParams(value && value !== "overview" ? { tab: value } : {}, {
      replace: true,
    });
  };

  return (
    <Container size="lg" py="lg" className={classes.root}>
      <DocumentTitle title={`${t("Analytics")} - ${space.name}`} />
      <div className={classes.header}>
        <div style={{ minWidth: 0 }}>
          <Title order={2}>{t("Space analytics")}</Title>
          <Text size="sm" c="dimmed" truncate>
            {space.name}
          </Text>
        </div>
      </div>

      {entitlements !== null && !hasAnalytics ? (
        <Box mt="lg">
          <UpgradeAlert message={t("Analytics is available in paid editions.")} />
        </Box>
      ) : analyticsDisabled ? (
        <Box mt="lg">
          <EmptyState
            icon={IconChartLine}
            title={
              workspaceDisabled
                ? t("Analytics is disabled in this workspace")
                : t("Analytics is disabled in this space")
            }
          />
        </Box>
      ) : (
        <Tabs value={tab} onChange={handleTabChange} keepMounted={false} mt="lg">
          <Group justify="flex-end" align="center" gap="sm" wrap="wrap">
            <Tabs.List style={{ flex: "1 1 auto" }}>
              <Tabs.Tab value="overview">{t("Overview")}</Tabs.Tab>
              <Tabs.Tab value="pages">{t("Pages")}</Tabs.Tab>
              <Tabs.Tab value="members">{t("Members")}</Tabs.Tab>
            </Tabs.List>
            <PeriodControl value={days} onChange={setDays} />
          </Group>

          <Tabs.Panel value="overview" pt="md">
            <OverviewDashboard
              data={overview.data}
              isRefetching={overview.isPlaceholderData}
              scope="space"
            />
          </Tabs.Panel>
          <Tabs.Panel value="pages" pt="md">
            <PagesTable
              data={pages.data}
              isRefetching={pages.isPlaceholderData}
              scope="space"
              exportName={`${space.slug}-page-analytics`}
            />
          </Tabs.Panel>
          <Tabs.Panel value="members" pt="md">
            {spaceId && (
              <MembersTable period={period} scope="space" spaceId={spaceId} />
            )}
          </Tabs.Panel>
        </Tabs>
      )}
    </Container>
  );
}
