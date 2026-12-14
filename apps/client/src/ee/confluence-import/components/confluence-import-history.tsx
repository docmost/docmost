import { useState } from "react";
import {
  Alert,
  Anchor,
  Button,
  Group,
  Modal,
  Progress,
  Skeleton,
  Stack,
  Table,
  Text,
  Tooltip,
  VisuallyHidden,
} from "@mantine/core";
import { IconAlertCircle, IconDownload } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { ConfluenceImportHistoryItem } from "@/ee/confluence-import/types/confluence-import.types";
import { CustomAvatar } from "@/components/ui/custom-avatar";
import { ModalFooter } from "@/components/ui/modal-footer";
import { ModalTitle } from "@/components/ui/modal-title";
import { StatusPill } from "@/components/ui/status-pill";
import rowClasses from "@/components/ui/clickable-table-row.module.css";
import { formattedDate } from "@/lib/time";
import NoTableResults from "@/components/common/no-table-results";
import { useConfluenceImportsQuery } from "@/ee/confluence-import/queries/confluence-import-queries";

const secondaryText = "var(--dds-text-secondary, var(--mantine-color-text))";

function ImportStatus({ item }: { item: ConfluenceImportHistoryItem }) {
  const { t } = useTranslation();
  if (item.cancelled) {
    return <StatusPill color="neutral">{t("Cancelled")}</StatusPill>;
  }
  if (item.status === "processing") {
    return <StatusPill color="blue">{t("Running")}</StatusPill>;
  }
  if (item.status === "success") {
    return <StatusPill color="green">{t("Completed")}</StatusPill>;
  }
  return <StatusPill color="red">{t("Failed")}</StatusPill>;
}

function phaseLabel(phase: string | null, t: (key: string) => string): string {
  if (!phase) return "—";
  if (phase === "history") return t("Page history");
  return t(phase.charAt(0).toUpperCase() + phase.slice(1));
}

function formatImportDuration(
  item: ConfluenceImportHistoryItem,
  language: string,
) {
  if (!item.finishedAt) return "—";
  const seconds = Math.round(
    (Date.parse(item.finishedAt) - Date.parse(item.createdAt)) / 1000,
  );
  if (!Number.isFinite(seconds) || seconds < 0) return "—";

  const units = [
    ["hour", Math.floor(seconds / 3600)],
    ["minute", Math.floor(seconds / 60) % 60],
    ["second", seconds % 60],
  ] as const;
  return units
    .filter(
      ([unit, value]) => value > 0 || (unit === "second" && seconds === 0),
    )
    .map(([unit, value]) =>
      value.toLocaleString(language, {
        style: "unit",
        unit,
        unitDisplay: "narrow",
      }),
    )
    .join(" ");
}

function ImportTimestamp({ label, value }: { label: string; value: string }) {
  const { i18n } = useTranslation();
  return (
    <div>
      <Text fz="sm" c="dimmed">
        {label}
      </Text>
      <Text component="time" dateTime={value} size="sm" display="block">
        {new Date(value).toLocaleString(i18n.language, {
          dateStyle: "medium",
          timeStyle: "medium",
        })}
      </Text>
    </div>
  );
}

function progressValue(item: ConfluenceImportHistoryItem) {
  if (item.status === "success") return 100;
  if (item.totalPages > 0) {
    return Math.min(
      100,
      Math.round((item.importedPages / item.totalPages) * 100),
    );
  }
  return item.status === "processing" ? 5 : 0;
}

function ProgressCell({ item }: { item: ConfluenceImportHistoryItem }) {
  const { t } = useTranslation();
  const value = progressValue(item);
  const userTotal =
    item.totalUsers === 0 &&
    (!item.currentPhase || item.currentPhase === "users")
      ? "?"
      : item.totalUsers;
  const color = item.cancelled
    ? "gray"
    : item.status === "failed"
      ? "red"
      : item.status === "success"
        ? "green"
        : undefined;

  return (
    <Stack gap={4}>
      <Progress
        aria-label={t("Progress")}
        value={value}
        color={color}
        size="xs"
        animated={!item.cancelled && item.status === "processing"}
      />
      <Group gap="xs" fz="xs" c={secondaryText} style={{ rowGap: 0 }}>
        <span>
          {item.importedPages}/{item.totalPages || "?"} {t("pages")}
        </span>
        <span>
          {item.importedSpaces}/{item.totalSpaces || "?"} {t("spaces")}
        </span>
        <span>
          {item.importedUsers}/{userTotal} {t("users")}
        </span>
      </Group>
    </Stack>
  );
}

function ImportStatsModal({
  item,
  onClose,
}: {
  item: ConfluenceImportHistoryItem | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();

  function optionalCount(requested: boolean, imported: number | null) {
    if (requested === false) return t("Not requested");
    return imported ?? t("Not recorded");
  }

  const stats = item
    ? [
        {
          label: t("Spaces"),
          imported: item.importedSpaces,
          total: item.totalSpaces,
        },
        {
          label: t("Pages"),
          imported: item.importedPages,
          total: item.totalPages,
        },
        {
          label: t("Blog posts (included in Pages)"),
          imported: optionalCount(
            item.includeBlogPosts,
            item.importedBlogPosts,
          ),
          total: item.importedBlogPosts == null ? null : item.totalBlogPosts,
        },
        {
          label: t("Page history revisions"),
          imported: optionalCount(
            item.includePageHistory,
            item.importedPageRevisions,
          ),
        },
        {
          label: t("Templates"),
          imported: item.importedTemplates,
          total: item.totalTemplates,
        },
        {
          label: t("Users"),
          imported: item.importedUsers,
          total: item.totalUsers,
        },
        {
          label: t("Groups"),
          imported: item.importedGroups,
          total: item.totalGroups,
        },
        {
          label: t("Attachments"),
          imported: item.importedAttachments,
          total: item.totalAttachments,
        },
        {
          label: t("Labels"),
          imported: item.importedLabels,
          total: item.totalLabels,
        },
        {
          label: t("Restricted pages"),
          imported: item.importedRestrictedPages,
          total: item.totalRestrictedPages,
        },
      ]
    : [];

  return (
    <Modal
      opened={!!item}
      onClose={onClose}
      title={
        <ModalTitle
          caption={
            <Text span inherit lineClamp={2} title={item?.siteUrl}>
              {item?.siteUrl}
            </Text>
          }
        >
          {t("Import details")}
        </ModalTitle>
      }
      closeButtonProps={{ "aria-label": t("Close") }}
      styles={{ content: { overflowWrap: "anywhere" } }}
      size="lg"
      centered
    >
      {item && (
        <>
          <Stack gap="md">
            {item.status === "failed" && item.errorMessage && (
              <Alert
                color="red"
                icon={<IconAlertCircle size={18} />}
                title={item.currentPhase && phaseLabel(item.currentPhase, t)}
              >
                {item.errorMessage}
              </Alert>
            )}
            <Group gap="lg" align="flex-start" justify="space-between">
              <ImportTimestamp label={t("Started at")} value={item.createdAt} />
              {item.finishedAt && (
                <>
                  <ImportTimestamp
                    label={t("Finished at")}
                    value={item.finishedAt}
                  />
                  <div>
                    <Text size="sm" c="dimmed">
                      {t("Duration")}
                    </Text>
                    <Text size="sm">
                      {formatImportDuration(item, i18n.language)}
                    </Text>
                  </div>
                </>
              )}
            </Group>
            <Table variant="vertical" layout="fixed">
              <Table.Tbody>
                {stats.map((stat) => (
                  <Table.Tr key={stat.label}>
                    <Table.Th scope="row" w="60%">
                      {stat.label}
                    </Table.Th>
                    <Table.Td ta="right" c={secondaryText}>
                      {stat.imported}
                      {stat.total != null && ` / ${stat.total}`}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Stack>
          <ModalFooter>
            <Button
              component="a"
              href={`/api/confluence-import/${item.fileTaskId}/log`}
              download
              variant="default"
              leftSection={<IconDownload size={16} />}
            >
              {t("Download import log")}
            </Button>
          </ModalFooter>
        </>
      )}
    </Modal>
  );
}

function TableSkeleton() {
  return (
    <>
      {["85%", "70%", "95%"].map((width) => (
        <Table.Tr key={width}>
          <Table.Td>
            <Stack gap="xs">
              <Skeleton height={14} width={width} />
              <Skeleton height={12} width="55%" />
            </Stack>
          </Table.Td>
          <Table.Td>
            <Skeleton height={20} width="80%" />
          </Table.Td>
          <Table.Td>
            <Skeleton height={12} width={width} />
          </Table.Td>
          <Table.Td>
            <Skeleton height={14} width="90%" />
          </Table.Td>
          <Table.Td>
            <Skeleton height={14} width="75%" />
          </Table.Td>
        </Table.Tr>
      ))}
    </>
  );
}

function ImportRow({
  item,
  onOpen,
}: {
  item: ConfluenceImportHistoryItem;
  onOpen: () => void;
}) {
  const { t, i18n } = useTranslation();
  const createdAt = new Date(item.createdAt);

  return (
    <Table.Tr className={rowClasses.row}>
      <Table.Td>
        <Stack gap={4}>
          <Anchor
            component="button"
            type="button"
            aria-haspopup="dialog"
            aria-label={t("Import details for {{site}} ({{date}})", {
              site: item.siteUrl,
              date: formattedDate(createdAt),
            })}
            onClick={onOpen}
            className={rowClasses.link}
            title={item.siteUrl}
            size="sm"
            fw={500}
            c="var(--mantine-color-text)"
            ta="left"
            truncate
          >
            {item.siteUrl.replace(/^https?:\/\//i, "")}
          </Anchor>
          {item.creatorName && (
            <Group gap={6} wrap="nowrap">
              <CustomAvatar
                avatarUrl={item.creatorAvatarUrl}
                name={item.creatorName}
                size={18}
              />
              <Text size="xs" c="dimmed" truncate>
                <VisuallyHidden>{t("Started by")} </VisuallyHidden>
                {item.creatorName}
              </Text>
            </Group>
          )}
        </Stack>
      </Table.Td>
      <Table.Td>
        <Stack gap={4}>
          <ImportStatus item={item} />
          {item.status === "failed" && item.errorMessage ? (
            <Tooltip label={item.errorMessage} multiline w={320}>
              <Text size="xs" c="red" truncate>
                {item.errorMessage}
              </Text>
            </Tooltip>
          ) : (
            item.currentPhase && (
              <Text size="xs" c="dimmed">
                <VisuallyHidden>{t("Phase")} </VisuallyHidden>
                {phaseLabel(item.currentPhase, t)}
              </Text>
            )
          )}
        </Stack>
      </Table.Td>
      <Table.Td>
        <ProgressCell item={item} />
      </Table.Td>
      <Table.Td c={secondaryText}>
        <time dateTime={item.createdAt}>
          {createdAt.toLocaleDateString(i18n.language, { dateStyle: "medium" })}
          <Text span display="block" size="xs" c="dimmed">
            {createdAt.toLocaleTimeString(i18n.language, {
              timeStyle: "short",
            })}
          </Text>
        </time>
      </Table.Td>
      <Table.Td c={secondaryText}>
        {formatImportDuration(item, i18n.language)}
      </Table.Td>
    </Table.Tr>
  );
}

export default function ConfluenceImportHistory() {
  const { t } = useTranslation();
  const { data, isLoading } = useConfluenceImportsQuery();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const items = data?.items ?? [];
  const selectedItem =
    items.find((item) => item.fileTaskId === selectedId) ?? null;

  return (
    <>
      <Table.ScrollContainer minWidth={800}>
        <Table
          layout="fixed"
          aria-busy={isLoading}
          aria-label={t("Import history")}
        >
          <Table.Thead>
            <Table.Tr>
              <Table.Th w="22%">{t("Site")}</Table.Th>
              <Table.Th w="15%">{t("Status")}</Table.Th>
              <Table.Th>{t("Progress")}</Table.Th>
              <Table.Th w="15%">{t("Started at")}</Table.Th>
              <Table.Th w="12%">{t("Duration")}</Table.Th>
            </Table.Tr>
          </Table.Thead>

          <Table.Tbody>
            {isLoading ? (
              <TableSkeleton />
            ) : items.length > 0 ? (
              items.map((item) => (
                <ImportRow
                  key={item.fileTaskId}
                  item={item}
                  onOpen={() => setSelectedId(item.fileTaskId)}
                />
              ))
            ) : (
              <NoTableResults colSpan={5} text={t("No imports yet")} />
            )}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>

      <ImportStatsModal
        item={selectedItem}
        onClose={() => setSelectedId(null)}
      />
    </>
  );
}
