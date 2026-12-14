import { Checkbox, Text, UnstyledButton } from "@mantine/core";
import { IconChevronRight, IconFiles } from "@tabler/icons-react";
import { EmptyState } from "@/components/ui/empty-state";
import { FileListSkeleton } from "@/features/integration/components/file-browser";
import pickerClasses from "@/features/integration/components/file-picker.module.css";
import { useTranslation } from "react-i18next";
import { modifiedTime } from "@/features/editor/components/microsoft/folder-table.utils";
import { fileTypeIcon } from "@/features/integration/utils/file-type-icon";
import { M365Item } from "@/features/microsoft/types/microsoft.types";
import { timeAgo } from "@/lib/time";
import classes from "./picker.module.css";

export function itemKey(item: Pick<M365Item, "driveId" | "itemId">): string {
  return `${item.driveId}:${item.itemId}`;
}

type Props = {
  items: M365Item[];
  loading: boolean;
  multiple?: boolean;
  selectedKeys: Set<string>;
  emptyLabel: string;
  onToggle: (item: M365Item) => void;
  onOpenFolder: (item: M365Item) => void;
};

export function PickerItemList({
  items,
  loading,
  multiple = true,
  selectedKeys,
  emptyLabel,
  onToggle,
  onOpenFolder,
}: Props) {
  const { t } = useTranslation();

  if (loading || !items.length) {
    return (
      <div className={pickerClasses.list} aria-busy={loading}>
        {loading ? <FileListSkeleton /> : <EmptyState compact icon={IconFiles} title={emptyLabel} />}
      </div>
    );
  }

  return (
    <div
      className={pickerClasses.list}
      role="listbox"
      aria-label={t("Files")}
      aria-multiselectable={multiple}
    >
      {items.map((item) => {
        const key = itemKey(item);
        const selected = selectedKeys.has(key);
        const isFolder = item.kind === "folder";
        const time = modifiedTime(item);
        const subtitle = [item.lastModifiedBy, time === undefined ? null : timeAgo(new Date(time))]
          .filter(Boolean)
          .join(" • ");

        return (
          <UnstyledButton
            key={key}
            role="option"
            aria-selected={selected}
            className={classes.row}
            onClick={() => (isFolder ? onOpenFolder(item) : onToggle(item))}
          >
            <span className={classes.selection}>
              {!isFolder && <Checkbox.Indicator checked={selected} aria-hidden />}
            </span>
            {fileTypeIcon({ name: item.name, mimeType: item.mimeType, kind: item.kind, size: 20 })}
            <span className={classes.rowMain}>
              <Text component="span" display="block" size="sm" fw={500} truncate>
                {item.name}
              </Text>
              {subtitle && (
                <Text component="span" display="block" size="xs" c="dimmed" truncate>
                  {subtitle}
                </Text>
              )}
            </span>
            {isFolder && <IconChevronRight size={16} stroke={1.5} />}
          </UnstyledButton>
        );
      })}
    </div>
  );
}
