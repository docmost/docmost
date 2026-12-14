import { ActionIcon, Menu, Text, Tooltip } from "@mantine/core";
import {
  IconArrowsSort,
  IconClock,
  IconListTree,
  IconSortAZ,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { OptionCheck } from "@/components/ui/option-check";
import { RadioMenuItem } from "@/components/ui/radio-menu-item";
import type { PageTreeSort } from "@/features/user/types/user.types";

type PageTreeSortMenuProps = {
  value: PageTreeSort;
  onChange: (value: PageTreeSort) => void;
  canReorder: boolean;
};

export function PageTreeSortMenu({
  value,
  onChange,
  canReorder,
}: PageTreeSortMenuProps) {
  const { t } = useTranslation();
  const options = [
    { value: "tree", label: t("Tree"), Icon: IconListTree },
    { value: "title", label: t("A-Z"), Icon: IconSortAZ },
    { value: "updatedAt", label: t("Last modified"), Icon: IconClock },
  ] as const;
  const current = options.find((option) => option.value === value) ?? options[0];
  const SortIcon = value === "tree" ? IconArrowsSort : current.Icon;
  const treeHint = canReorder ? t("Drag to reorder") : undefined;

  return (
    <Menu width={200} shadow="md" position="bottom-start" withArrow>
      <Menu.Target>
        <Tooltip label={t("Sort pages")} withArrow position="top">
          <ActionIcon
            variant="default"
            size={18}
            radius={4}
            aria-label={t("Sort pages")}
            aria-description={current.label}
          >
            <SortIcon size={15} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{t("Sort by")}</Menu.Label>
        {options.map(({ value: sort, label, Icon }) => (
          <Menu.Item
            key={sort}
            component={RadioMenuItem}
            aria-checked={value === sort}
            aria-label={label}
            aria-description={sort === "tree" ? treeHint : undefined}
            fw={value === sort ? 500 : undefined}
            leftSection={<Icon size={16} />}
            rightSection={value === sort && <OptionCheck />}
            onClick={() => {
              if (sort !== value) onChange(sort);
            }}
          >
            {label}
            {sort === "tree" && treeHint && (
              <Text size="xs" c="dimmed">
                {treeHint}
              </Text>
            )}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
