import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Grid, Skeleton, Stack, Table, Text } from "@mantine/core";
import { IconSearch, IconSearchOff } from "@tabler/icons-react";
import clsx from "clsx";
import classes from "@/ee/analytics/styles/analytics.module.css";
import {
  IAnalyticsSearches,
  ISearchQueryRow,
} from "@/ee/analytics/types/analytics.types";
import { MetricTabs } from "@/ee/analytics/components/metric-tabs";
import { AnalyticsCard } from "@/ee/analytics/components/analytics-card";
import { TrendChart } from "@/ee/analytics/components/charts/trend-chart";
import {
  BarList,
  BarListValueHeader,
} from "@/ee/analytics/components/charts/bar-list";
import { SortHeader } from "@/ee/analytics/components/sort-header";
import { NumberCell } from "@/ee/analytics/components/pages-table";
import { useTableSort } from "@/ee/analytics/hooks/use-table-sort";
import NoTableResults from "@/components/common/no-table-results";
import Paginate from "@/components/common/paginate";
import {
  formatCount,
  formatPercent,
  ratio,
} from "@/ee/analytics/lib/analytics-format";

const PAGE_SIZE = 15;

type SortKey = "query" | "searches" | "searchers" | "ctr" | "avgResults";

type SearchesPanelProps = {
  data: IAnalyticsSearches | undefined;
  isRefetching: boolean;
};

export function SearchesPanel({ data, isRefetching }: SearchesPanelProps) {
  const { t } = useTranslation();
  const totals = data?.totals;
  const previous = data?.previousTotals;

  return (
    <Stack
      gap="md"
      className={clsx(isRefetching ? classes.refetching : classes.settled)}
    >
      <AnalyticsCard bodyless>
        {totals ? (
          <MetricTabs
            ariaLabel={t("Search metrics")}
            items={[
              {
                key: "searches",
                label: t("Searches"),
                value: totals.searches,
                previous: previous?.searches,
              },
              {
                key: "searchers",
                label: t("Members searching"),
                value: totals.searchers,
                previous: previous?.searchers,
              },
              {
                key: "ctr",
                label: t("Click-through rate"),
                value: ratio(totals.clicks, totals.searches),
                previous: previous
                  ? ratio(previous.clicks, previous.searches)
                  : null,
                formatValue: (value) => formatPercent(value),
              },
              {
                key: "zero",
                label: t("No results"),
                value: ratio(totals.zeroResults, totals.searches),
                previous: previous
                  ? ratio(previous.zeroResults, previous.searches)
                  : null,
                formatValue: (value) => formatPercent(value),
                lowerIsBetter: true,
              },
            ]}
          />
        ) : (
          <div className={classes.cardBody}>
            <TableSkeletonBlock />
          </div>
        )}
        <div className={classes.cardBody}>
          {data && (
            <div className={classes.legend} style={{ marginBottom: 8 }}>
              <span className={classes.legendItem}>
                <span
                  className={classes.legendSwatch}
                  style={{ background: "var(--analytics-series-1)" }}
                />
                {t("Searches")}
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
          )}
          {data && (
            <TrendChart
              ariaLabel={t("Searches over time")}
              height={180}
              buckets={data.series.map((point) => point.bucket)}
              interval={data.period.interval}
              series={[
                ...(data.previousSeries
                  ? [
                      {
                        key: "previous",
                        label: t("Previous period"),
                        color: "var(--analytics-muted)",
                        kind: "comparison" as const,
                        values: data.previousSeries.map(
                          (point) => point.searches,
                        ),
                        buckets: data.previousSeries.map(
                          (point) => point.bucket,
                        ),
                      },
                    ]
                  : []),
                {
                  key: "searches",
                  label: t("Searches"),
                  color: "var(--analytics-series-1)",
                  kind: "bar" as const,
                  values: data.series.map((point) => point.searches),
                },
              ]}
            />
          )}
        </div>
      </AnalyticsCard>

      {data?.permissions.canViewSearchTerms && <SearchTerms data={data} />}
    </Stack>
  );
}

function SearchTerms({ data }: { data: IAnalyticsSearches }) {
  const { t } = useTranslation();
  const [page, setPage] = useState(1);

  const { sorted, sort, toggle } = useTableSort<ISearchQueryRow, SortKey>(
    data.queries,
    {
      query: (row) => row.query,
      searches: (row) => row.searches,
      searchers: (row) => row.searchers,
      ctr: (row) => ratio(row.clicks, row.searches),
      avgResults: (row) => row.avgResults,
    },
    { key: "searches", order: "desc" },
  );

  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = sorted.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const sortProps = (key: SortKey, defaultOrder: "asc" | "desc" = "desc") => ({
    active: sort.key === key,
    order: sort.order,
    onSort: () => {
      toggle(key, defaultOrder);
      setPage(1);
    },
  });

  /* CSV export is deferred until it can run as a background job.
  const handleExport = () => {
    const csv = toCsv(sorted, [
      { header: t("Search term"), value: (row) => row.query },
      { header: t("Searches"), value: (row) => row.searches },
      { header: t("Searchers"), value: (row) => row.searchers },
      { header: t("Clicks"), value: (row) => row.clicks },
      { header: t("Average results"), value: (row) => row.avgResults },
      {
        header: t("Searches with no results"),
        value: (row) => row.zeroResults,
      },
      { header: t("Last searched"), value: (row) => row.lastSearchedAt },
    ]);
    downloadCsv(csvFilename("search-analytics", data.period), csv);
  };
  */

  return (
    <Grid gap="md">
      <Grid.Col span={{ base: 12, md: 8 }}>
        <AnalyticsCard
          title={t("Top searches")}
          /* action={
            <Button
              size="compact-sm"
              variant="default"
              leftSection={<IconDownload size={14} />}
              onClick={handleExport}
              disabled={sorted.length === 0}
            >
              {t("Export CSV")}
            </Button>
          } */
        >
          <Table.ScrollContainer minWidth={460} className={classes.cardTable}>
            <Table>
              <Table.Thead>
                <Table.Tr>
                  <SortHeader
                    label={t("Search term")}
                    align="left"
                    {...sortProps("query", "asc")}
                  />
                  <SortHeader
                    label={t("Searches")}
                    {...sortProps("searches")}
                  />
                  <SortHeader
                    label={t("Searchers")}
                    {...sortProps("searchers")}
                  />
                  <SortHeader
                    label={t("Click-through")}
                    {...sortProps("ctr")}
                  />
                  <SortHeader
                    label={t("Results")}
                    description={t("Average results")}
                    {...sortProps("avgResults")}
                  />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {visible.length === 0 ? (
                  <NoTableResults colSpan={5} text={t("No searches")} />
                ) : (
                  visible.map((row) => (
                    <Table.Tr key={row.query}>
                      <Table.Td maw={180}>
                        <Text size="sm" truncate title={row.query}>
                          {row.query}
                        </Text>
                      </Table.Td>
                      <NumberCell value={formatCount(row.searches)} />
                      <NumberCell value={formatCount(row.searchers)} />
                      <NumberCell
                        value={formatPercent(ratio(row.clicks, row.searches))}
                      />
                      <NumberCell value={formatCount(row.avgResults)} />
                    </Table.Tr>
                  ))
                )}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
          <Paginate
            hasPrevPage={currentPage > 1}
            hasNextPage={currentPage < pageCount}
            onPrev={() => setPage(currentPage - 1)}
            onNext={() => setPage(currentPage + 1)}
          />
        </AnalyticsCard>
      </Grid.Col>
      <Grid.Col span={{ base: 12, md: 4 }}>
        <AnalyticsCard
          title={t("Searches with no results")}
          action={<BarListValueHeader>{t("Searches")}</BarListValueHeader>}
        >
          <BarList
            emptyIcon={IconSearch}
            emptyText={
              data.totals.searches
                ? t("All searches returned results")
                : t("No searches")
            }
            valueLabel={(value) => t("{{count}} searches", { count: value })}
            items={data.zeroResultQueries.slice(0, 10).map((row) => ({
              key: row.query,
              label: row.query,
              value: row.zeroResults,
              icon: <IconSearchOff size={14} stroke={1.5} aria-hidden />,
            }))}
          />
        </AnalyticsCard>
      </Grid.Col>
    </Grid>
  );
}

function TableSkeletonBlock() {
  return (
    <Stack gap={8}>
      {Array.from({ length: 5 }, (_, index) => (
        <Skeleton key={index} height={24} width={`${88 - index * 11}%`} />
      ))}
    </Stack>
  );
}
