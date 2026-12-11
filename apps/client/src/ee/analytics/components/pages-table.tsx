import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import {
  Button,
  Group,
  Select,
  Skeleton,
  Table,
  Text,
  useMantineTheme,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import {
  IconClockExclamation,
  IconDownload,
  IconFileDescription,
} from "@tabler/icons-react";
import clsx from "clsx";
import classes from "@/ee/analytics/styles/analytics.module.css";
import {
  IAnalyticsPages,
  IPageActivityRow,
} from "@/ee/analytics/types/analytics.types";
import { useTableSort } from "@/ee/analytics/hooks/use-table-sort";
import { SortHeader } from "@/ee/analytics/components/sort-header";
import NoTableResults from "@/components/common/no-table-results";
import Paginate from "@/components/common/paginate";
import { SearchInput } from "@/components/ui/search-input";
import { buildPageUrl } from "@/features/page/page.utils";
import { shortTimeAgo } from "@/lib/time";
import {
  csvFilename,
  downloadCsv,
  formatCount,
  formatDate,
  toCsv,
} from "@/ee/analytics/lib/analytics-format";
import { getAppUrl } from "@/lib/config";

const PAGE_SIZE = 25;
const STALE_DAYS = 90;

type SortKey =
  | "title"
  | "views"
  | "viewers"
  | "edits"
  | "comments"
  | "lastViewedAt"
  | "updatedAt";

type PagesTableProps = {
  data: IAnalyticsPages | undefined;
  isRefetching: boolean;
  scope: "workspace" | "space";
  exportName: string;
};

export function PagesTable({
  data,
  isRefetching,
  scope,
  exportName,
}: PagesTableProps) {
  const { t } = useTranslation();
  const theme = useMantineTheme();
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, 250);
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const [staleOnly, setStaleOnly] = useState(false);
  const [page, setPage] = useState(1);

  const items = data?.items ?? [];
  const spaceOptions = useMemo(() => {
    const spaces = new Map<string, string>();
    items.forEach((row) =>
      spaces.set(row.page.spaceId, row.page.spaceName || row.page.spaceSlug),
    );
    return [...spaces.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [items]);

  const filtered = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase();
    const staleBefore = Date.now() - STALE_DAYS * 86_400_000;
    return items.filter((row) => {
      if (spaceId && row.page.spaceId !== spaceId) return false;
      if (staleOnly && new Date(row.page.updatedAt).getTime() > staleBefore) {
        return false;
      }
      return !needle || (row.page.title ?? "").toLowerCase().includes(needle);
    });
  }, [items, debouncedSearch, spaceId, staleOnly]);

  const { sorted, sort, toggle } = useTableSort<IPageActivityRow, SortKey>(
    filtered,
    {
      title: (row) => (row.page.title ?? "").toLowerCase(),
      views: (row) => row.views,
      viewers: (row) => row.viewers,
      edits: (row) => row.edits,
      comments: (row) => row.comments,
      lastViewedAt: (row) =>
        row.lastViewedAt ? new Date(row.lastViewedAt).getTime() : null,
      updatedAt: (row) => new Date(row.page.updatedAt).getTime(),
    },
    { key: "views", order: "desc" },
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

  const handleExport = () => {
    if (!data) return;
    const csv = toCsv(sorted, [
      { header: t("Page"), value: (row) => row.page.title || t("Untitled") },
      { header: t("Space"), value: (row) => row.page.spaceName },
      { header: t("Views"), value: (row) => row.views },
      { header: t("Unique viewers"), value: (row) => row.viewers },
      { header: t("Edits"), value: (row) => row.edits },
      { header: t("Comments"), value: (row) => row.comments },
      { header: t("Last viewed"), value: (row) => row.lastViewedAt },
      { header: t("Last updated"), value: (row) => row.page.updatedAt },
      {
        header: t("Link"),
        value: (row) =>
          getAppUrl() +
          buildPageUrl(row.page.spaceSlug, row.page.slugId, row.page.title),
      },
    ]);
    downloadCsv(csvFilename(exportName, data.period), csv);
  };

  const columnCount = 7;

  return (
    <div className={clsx(isRefetching ? classes.refetching : classes.settled)}>
      <Group gap="sm" mb="md" wrap="wrap">
        <SearchInput
          w={220}
          placeholder={t("Search pages")}
          aria-label={t("Search pages")}
          value={search}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
            setPage(1);
          }}
        />
        {scope === "workspace" && (
          <Select
            size="xs"
            w={200}
            placeholder={t("All spaces")}
            aria-label={t("Filter by space")}
            data={spaceOptions}
            value={spaceId}
            onChange={(value) => {
              setSpaceId(value);
              setPage(1);
            }}
            clearable
            searchable
          />
        )}
        <Button
          variant={staleOnly ? "light" : "subtle"}
          color={staleOnly ? theme.primaryColor : "gray"}
          size="xs"
          radius="xl"
          leftSection={<IconClockExclamation size={16} />}
          aria-pressed={staleOnly}
          onClick={() => {
            setStaleOnly(!staleOnly);
            setPage(1);
          }}
        >
          {t("Not updated in 90 days")}
        </Button>
        <Button
          size="xs"
          variant="default"
          ml="auto"
          leftSection={<IconDownload size={16} />}
          onClick={handleExport}
          disabled={!data || sorted.length === 0}
        >
          {t("Export CSV")}
        </Button>
      </Group>

      <Table.ScrollContainer minWidth={720}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <SortHeader label={t("Page")} align="left" {...sortProps("title", "asc")} />
              <SortHeader label={t("Views")} {...sortProps("views")} />
              <SortHeader label={t("Viewers")} description={t("Unique viewers")} {...sortProps("viewers")} />
              <SortHeader label={t("Edits")} {...sortProps("edits")} />
              <SortHeader label={t("Comments")} {...sortProps("comments")} />
              <SortHeader label={t("Viewed")} description={t("Last viewed")} {...sortProps("lastViewedAt")} />
              <SortHeader label={t("Updated")} description={t("Last updated")} {...sortProps("updatedAt")} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {!data ? (
              <TableSkeleton columns={columnCount} />
            ) : visible.length === 0 ? (
              <NoTableResults
                colSpan={columnCount}
                text={t("No page activity in this period")}
              />
            ) : (
              visible.map((row) => (
                <Table.Tr key={row.page.id}>
                  <Table.Td maw={250}>
                    <Group gap={8} wrap="nowrap">
                      {row.page.icon ? (
                        <span aria-hidden>{row.page.icon}</span>
                      ) : (
                        <IconFileDescription size={16} stroke={1.5} aria-hidden />
                      )}
                      <div style={{ minWidth: 0 }}>
                        <Text
                          component={Link}
                          to={buildPageUrl(
                            row.page.spaceSlug,
                            row.page.slugId,
                            row.page.title,
                          )}
                          size="sm"
                          fw={500}
                          truncate
                          className={classes.titleLink}
                          display="block"
                        >
                          {row.page.title || t("Untitled")}
                        </Text>
                        {scope === "workspace" && (
                          <Text size="xs" c="dimmed" truncate>
                            {row.page.spaceName}
                          </Text>
                        )}
                      </div>
                    </Group>
                  </Table.Td>
                  <NumberCell value={formatCount(row.views)} />
                  <NumberCell value={formatCount(row.viewers)} />
                  <NumberCell value={formatCount(row.edits)} />
                  <NumberCell value={formatCount(row.comments)} />
                  <DateCell value={row.lastViewedAt} />
                  <DateCell value={row.page.updatedAt} />
                </Table.Tr>
              ))
            )}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      <Group justify="space-between" align="center" mt="xs">
        <Text size="xs" c="dimmed">
          {data &&
            t("{{count}} pages with views or edits", {
              count: sorted.length,
            })}
        </Text>
        <Paginate
          hasPrevPage={currentPage > 1}
          hasNextPage={currentPage < pageCount}
          onPrev={() => setPage(currentPage - 1)}
          onNext={() => setPage(currentPage + 1)}
        />
      </Group>
    </div>
  );
}

export function NumberCell({ value }: { value: string }) {
  return (
    <Table.Td ta="right" className={classes.numeric}>
      <Text size="sm" span>
        {value}
      </Text>
    </Table.Td>
  );
}

export function DateCell({ value }: { value: string | null }) {
  return (
    <Table.Td ta="right" className={classes.numeric}>
      {value ? (
        <Text size="sm" c="dimmed" span title={formatDate(value)}>
          {shortTimeAgo(new Date(value))}
        </Text>
      ) : (
        <Text size="sm" c="dimmed" span>
          –
        </Text>
      )}
    </Table.Td>
  );
}

export function TableSkeleton({ columns }: { columns: number }) {
  return (
    <>
      {Array.from({ length: 8 }, (_, row) => (
        <Table.Tr key={row}>
          {Array.from({ length: columns }, (_, column) => (
            <Table.Td key={column}>
              <Skeleton
                height={12}
                width={column === 0 ? `${70 - (row % 3) * 15}%` : 36}
                ml={column === 0 ? 0 : "auto"}
              />
            </Table.Td>
          ))}
        </Table.Tr>
      ))}
    </>
  );
}
