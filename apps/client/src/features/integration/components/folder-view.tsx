import { ActionIcon, Menu, SegmentedControl, VisuallyHidden } from "@mantine/core";
import { IconArrowsSort, IconLayoutGrid, IconList } from "@tabler/icons-react";
import type { FolderView } from "@docmost/editor-ext";
import { useTranslation } from "react-i18next";
import { OptionCheck } from "@/components/ui/option-check";
import { RadioMenuItem } from "@/components/ui/radio-menu-item";
import classes from "./folder-view.module.css";

export type FolderLayoutProps = {
  layout: FolderView;
  onLayoutChange: (view: FolderView) => void;
};

export function FolderViewControl({ layout, onLayoutChange }: FolderLayoutProps) {
  const { t } = useTranslation();
  const views = [
    { value: "list", label: t("List view"), Icon: IconList },
    { value: "gallery", label: t("Gallery view"), Icon: IconLayoutGrid },
  ] as const;
  return (
    <SegmentedControl<FolderView>
      size="xs"
      aria-label={t("Folder view")}
      value={layout}
      onChange={onLayoutChange}
      data={views.map(({ value, label, Icon }) => ({
        value,
        label: (
          <span className={classes.viewIcon} title={label}>
            <Icon size={16} aria-hidden />
            <VisuallyHidden>{label}</VisuallyHidden>
          </span>
        ),
      }))}
    />
  );
}

type SortMenuProps<T extends string> = {
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
  direction?: "asc" | "desc";
  onDirectionChange?: (direction: "asc" | "desc") => void;
};

export function FileSortMenu<T extends string>({
  options,
  value,
  onChange,
  direction,
  onDirectionChange,
}: SortMenuProps<T>) {
  const { t } = useTranslation();
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <ActionIcon color="gray" variant="subtle" title={t("Sort files")} aria-label={t("Sort files")}>
          <IconArrowsSort size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {options.map((option) => (
          <Menu.Item
            key={option.value}
            component={RadioMenuItem}
            aria-checked={value === option.value}
            rightSection={value === option.value && <OptionCheck />}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </Menu.Item>
        ))}
        {onDirectionChange && (
          <>
            <Menu.Divider />
            {(["asc", "desc"] as const).map((order) => (
              <Menu.Item
                key={order}
                component={RadioMenuItem}
                aria-checked={direction === order}
                rightSection={direction === order && <OptionCheck />}
                onClick={() => onDirectionChange(order)}
              >
                {order === "asc" ? t("Ascending") : t("Descending")}
              </Menu.Item>
            ))}
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}
