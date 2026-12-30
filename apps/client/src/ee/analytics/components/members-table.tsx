import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Group, Select, Table, Text } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import clsx from "clsx";
import classes from "@/ee/analytics/styles/analytics.module.css";
import {
  IMembersParams,
  IPeriodParams,
  MemberSortKey,
  MemberStatus,
} from "@/ee/analytics/types/analytics.types";
import {
  useSpaceMembersQuery,
  useWorkspaceMembersQuery,
} from "@/ee/analytics/queries/analytics-query";
import { ReportContent } from "@/ee/analytics/components/report-content";
import { SortHeader } from "@/ee/analytics/components/sort-header";
import { UserName } from "@/ee/analytics/components/user-name";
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
import { formatCount } from "@/ee/analytics/lib/analytics-format";

const PAGE_SIZE = 25;
// const EXPORT_PAGE_SIZE = 100;

type MembersTableProps = {
  period: IPeriodParams;
  scope: "workspace" | "space";
  spaceId?: string;
};

export function MembersTable({ period, scope, spaceId }: MembersTableProps) {
  const { t } = useTranslation();
  const [search, setSearch] = useState("");
  const [debouncedSearch] = useDebouncedValue(search, 300);
  // const [exporting, setExporting] = useState(false);
  const [state, setState] = useState<Omit<IMembersParams, "query">>({
    page: 1,
    limit: PAGE_SIZE,
    sort: "views",
    order: "desc",
    status: "all",
  });
  const reportKey = `${scope}:${spaceId}:${period.days}:${period.timezone}`;
  const [previousReport, setPreviousReport] = useState(reportKey);
  if (previousReport !== reportKey) {
    setPreviousReport(reportKey);
    setState({ ...state, page: 1 });
  }

  const params: IMembersParams = {
    ...state,
    query: debouncedSearch.trim() || undefined,
  };

  const workspaceQuery = useWorkspaceMembersQuery(
    period,
    params,
    scope === "workspace",
  );
  const spaceQuery = useSpaceMembersQuery(
    scope === "space" ? spaceId : undefined,
    period,
    params,
  );
  const report = scope === "workspace" ? workspaceQuery : spaceQuery;
  const { data, isPlaceholderData } = report;

  const pageCount = data ? Math.max(1, Math.ceil(data.total / data.limit)) : 1;

  const sortProps = (key: MemberSortKey, defaultOrder: "asc" | "desc" = "desc") => ({
    active: state.sort === key,
    order: state.order,
    onSort: () =>
      setState((current) => ({
        ...current,
        page: 1,
        sort: key,
        order:
          current.sort === key
            ? current.order === "asc"
              ? "desc"
              : "asc"
            : defaultOrder,
      })),
  });

  const roleLabel = (role: string | null) =>
    role === "owner" ? t("Owner") : role === "admin" ? t("Admin") : t("Member");

  /* CSV export is deferred until it can run as a background job.
  const handleExport = async () => {
    if (!data) return;
    setExporting(true);
    try {
      const rows: IMemberActivityRow[] = [];
      for (let page = 1; ; page++) {
        const exportParams = { ...params, page, limit: EXPORT_PAGE_SIZE };
        const result =
          scope === "workspace"
            ? await getWorkspaceMembers({ ...period, ...exportParams })
            : await getSpaceMembers({ ...period, ...exportParams, spaceId });
        rows.push(...result.items);
        if (rows.length >= result.total || result.items.length === 0) break;
      }
      const csv = toCsv(rows, [
        { header: t("Name"), value: (row) => row.user.name },
        { header: t("Email"), value: (row) => row.user.email },
        ...(scope === "workspace"
          ? [{ header: t("Role"), value: (row: IMemberActivityRow) => row.role }]
          : []),
        { header: t("Views"), value: (row) => row.views },
        { header: t("Pages viewed"), value: (row) => row.pagesViewed },
        { header: t("Edits"), value: (row) => row.edits },
        { header: t("Pages edited"), value: (row) => row.pagesEdited },
        { header: t("Pages created"), value: (row) => row.pagesCreated },
        { header: t("Comments"), value: (row) => row.comments },
        { header: t("Last active"), value: (row) => row.lastActiveAt },
      ]);
      downloadCsv(csvFilename("member-analytics", data.period), csv);
    } finally {
      setExporting(false);
    }
  };
  */

  const columnCount = scope === "workspace" ? 8 : 7;

  return (
    <div className={clsx(isPlaceholderData ? classes.refetching : classes.settled)}>
      <Group gap="sm" mb="md">
        <SearchInput
          w={220}
          placeholder={t("Search members")}
          aria-label={t("Search members")}
          value={search}
          onChange={(event) => {
            setSearch(event.currentTarget.value);
            setState((current) => ({ ...current, page: 1 }));
          }}
        />
        {scope === "workspace" && (
          <Select
            size="xs"
            w={180}
            aria-label={t("Filter by activity")}
            data={[
              { value: "all", label: t("All members") },
              { value: "active", label: t("Active") },
              { value: "inactive", label: t("Inactive") },
            ]}
            value={state.status}
            onChange={(value) =>
              setState((current) => ({
                ...current,
                page: 1,
                status: (value as MemberStatus) ?? "all",
              }))
            }
            allowDeselect={false}
          />
        )}
        {/* <Button
          size="xs"
          variant="default"
          ml="auto"
          leftSection={<IconDownload size={16} />}
          onClick={handleExport}
          loading={exporting}
          disabled={!data || data.total === 0}
        >
          {t("Export CSV")}
        </Button> */}
      </Group>

      <ReportContent query={report}>
        <Table.ScrollContainer minWidth={760}>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <SortHeader label={t("Member")} align="left" {...sortProps("name", "asc")} />
                {scope === "workspace" && <Table.Th>{t("Role")}</Table.Th>}
                <SortHeader label={t("Views")} {...sortProps("views")} />
                <SortHeader label={t("Pages viewed")} {...sortProps("pagesViewed")} />
                <SortHeader label={t("Edits")} {...sortProps("edits")} />
                <SortHeader label={t("Pages created")} {...sortProps("pagesCreated")} />
                <SortHeader label={t("Comments")} {...sortProps("comments")} />
                <SortHeader label={t("Last active")} {...sortProps("lastActiveAt")} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {!data ? (
                <TableSkeleton columns={columnCount} />
              ) : data.items.length === 0 ? (
                <NoTableResults colSpan={columnCount} text={t("No members found")} />
              ) : (
                data.items.map((row) => (
                  <Table.Tr key={row.user.id}>
                    <Table.Td maw={280}>
                      <Group gap="sm" wrap="nowrap">
                        <CustomAvatar
                          name={row.user.name || row.user.email}
                          avatarUrl={row.user.avatarUrl}
                          size={30}
                        />
                        <div style={{ minWidth: 0 }}>
                          <UserName user={row.user} />
                          <Text size="xs" c="dimmed" truncate>
                            {row.user.email}
                          </Text>
                        </div>
                      </Group>
                    </Table.Td>
                    {scope === "workspace" && (
                      <Table.Td>
                        <Tag>{roleLabel(row.role)}</Tag>
                      </Table.Td>
                    )}
                    <NumberCell value={formatCount(row.views)} />
                    <NumberCell value={formatCount(row.pagesViewed)} />
                    <NumberCell value={formatCount(row.edits)} />
                    <NumberCell value={formatCount(row.pagesCreated)} />
                    <NumberCell value={formatCount(row.comments)} />
                    <DateCell value={row.lastActiveAt} />
                  </Table.Tr>
                ))
              )}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>

        <Group justify="space-between" align="center" mt="xs">
          <Text size="xs" c="dimmed">
            {data &&
              (scope === "workspace"
                ? t("{{active}} of {{total}} active", {
                    active: data.activeCount,
                    total: data.memberCount,
                  })
                : t("{{count}} active members", {
                    count: data.activeCount,
                  }))}
          </Text>
          <Paginate
            hasPrevPage={state.page > 1}
            hasNextPage={state.page < pageCount}
            onPrev={() =>
              setState((current) => ({ ...current, page: current.page - 1 }))
            }
            onNext={() =>
              setState((current) => ({ ...current, page: current.page + 1 }))
            }
          />
        </Group>
      </ReportContent>
    </div>
  );
}
