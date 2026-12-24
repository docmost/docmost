import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Button, Group, Table, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconDownload } from "@tabler/icons-react";
import clsx from "clsx";
import classes from "@/ee/analytics/styles/analytics.module.css";
import {
  IAnalyticsSpaces,
  ISpaceActivityRow,
} from "@/ee/analytics/types/analytics.types";
import { useTableSort } from "@/ee/analytics/hooks/use-table-sort";
import { SortHeader } from "@/ee/analytics/components/sort-header";
import {
  DateCell,
  NumberCell,
  TableSkeleton,
} from "@/ee/analytics/components/pages-table";
import NoTableResults from "@/components/common/no-table-results";
import Paginate from "@/components/common/paginate";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { SearchInput } from "@/components/ui/search-input";
import { Tag } from "@/components/ui/tag";
import { AvatarIconType } from "@/features/attachments/types/attachment.types";
import {
  csvFilename,
  downloadCsv,
  formatCount,
  toCsv,
} from "@/ee/analytics/lib/analytics-format";

const PAGE_SIZE = 25;

type SortKey =
  | "name"
  | "views"
  | "viewers"
  | "pagesViewed"
  | "edits"
  | "contributors"
  | "pagesCreated"
  | "comments"
  | "lastViewedAt";

type SpacesTableProps = {
  data: IAnalyticsSpaces | undefined;
  isRefetching: boolean;
};

export function SpacesTable({ data, isRefetching }: SpacesTableProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, 250);
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const needle = debouncedSearch.trim().toLowerCase();
    return (data?.items ?? []).filter(
      (row) => !needle || (row.space.name ?? "").toLowerCase().includes(needle),
    );
  }, [data, debouncedSearch]);

  const { sorted, sort, toggle } = useTableSort<ISpaceActivityRow, SortKey>(
    filtered,
    {
      name: (row) => (row.space.name ?? row.space.slug).toLowerCase(),
      views: (row) => row.views,
      viewers: (row) => row.viewers,
      pagesViewed: (row) => row.pagesViewed,
      edits: (row) => row.edits,
      contributors: (row) => row.contributors,
      pagesCreated: (row) => row.pagesCreated,
      comments: (row) => row.comments,
      lastViewedAt: (row) =>
        row.lastViewedAt ? new Date(row.lastViewedAt).getTime() : null,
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
      { header: t("Space"), value: (row) => row.space.name },
      { header: t("Views"), value: (row) => row.views },
      { header: t("Unique viewers"), value: (row) => row.viewers },
      { header: t("Pages viewed"), value: (row) => row.pagesViewed },
      { header: t("Edits"), value: (row) => row.edits },
      { header: t("Contributors"), value: (row) => row.contributors },
      { header: t("Pages created"), value: (row) => row.pagesCreated },
      { header: t("Comments"), value: (row) => row.comments },
      { header: t("Last viewed"), value: (row) => row.lastViewedAt },
    ]);
    downloadCsv(csvFilename("space-analytics", data.period), csv);
  };

  const columnCount = 9;

  return (
    <div className={clsx(isRefetching ? classes.refetching : classes.settled)}>
      <Group gap="sm" mb="md">
        <SearchInput
          w={220}
          placeholder={t("Search spaces")}
          aria-label={t("Search spaces")}
          value={search}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
            setPage(1);
          }}
        />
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

      <Table.ScrollContainer minWidth={820}>
        <Table>
          <Table.Thead>
            <Table.Tr>
              <SortHeader label={t("Space")} align="left" {...sortProps("name", "asc")} />
              <SortHeader label={t("Views")} {...sortProps("views")} />
              <SortHeader label={t("Viewers")} description={t("Unique viewers")} {...sortProps("viewers")} />
              <SortHeader label={t("Pages")} description={t("Pages viewed")} {...sortProps("pagesViewed")} />
              <SortHeader label={t("Edits")} {...sortProps("edits")} />
              <SortHeader label={t("Contributors")} {...sortProps("contributors")} />
              <SortHeader label={t("Created")} description={t("Pages created")} {...sortProps("pagesCreated")} />
              <SortHeader label={t("Comments")} {...sortProps("comments")} />
              <SortHeader label={t("Viewed")} description={t("Last viewed")} {...sortProps("lastViewedAt")} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {!data ? (
              <TableSkeleton columns={columnCount} />
            ) : visible.length === 0 ? (
              <NoTableResults colSpan={columnCount} text={t("No spaces found")} />
            ) : (
              visible.map((row) => (
                <Table.Tr key={row.space.id}>
                  <Table.Td maw={240}>
                    <Group gap={8} wrap="nowrap">
                      <CustomAvatar
                        name={row.space.name || row.space.slug}
                        avatarUrl={row.space.logo}
                        type={AvatarIconType.SPACE_ICON}
                        size={22}
                        radius="sm"
                      />
                      <Text size="sm" fw={500} truncate>
                        {row.canAccessSpace ? (
                          <Link
                            to={`/s/${row.space.slug}`}
                            className={classes.titleLink}
                          >
                            {row.space.name || row.space.slug}
                          </Link>
                        ) : (
                          row.space.name || row.space.slug
                        )}
                      </Text>
                      {row.space.archivedAt && <Tag>{t("Archived")}</Tag>}
                      {row.space.isPersonal && <Tag>{t("Personal")}</Tag>}
                    </Group>
                  </Table.Td>
                  <NumberCell value={formatCount(row.views)} />
                  <NumberCell value={formatCount(row.viewers)} />
                  <NumberCell value={formatCount(row.pagesViewed)} />
                  <NumberCell value={formatCount(row.edits)} />
                  <NumberCell value={formatCount(row.contributors)} />
                  <NumberCell value={formatCount(row.pagesCreated)} />
                  <NumberCell value={formatCount(row.comments)} />
                  <DateCell value={row.lastViewedAt} />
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
    </div>
  );
}
