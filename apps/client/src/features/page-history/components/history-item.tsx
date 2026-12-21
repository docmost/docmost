import {
  Text,
  UnstyledButton,
  ActionIcon,
  Checkbox,
  Menu,
} from "@mantine/core";
import { IconArrowsDiff, IconDots, IconRestore } from "@tabler/icons-react";
import HistoryContributors from "./history-contributors";
import { formattedDate } from "@/lib/time";
import classes from "./css/history.module.css";
import clsx from "clsx";
import { IPageHistory } from "@/features/page-history/types/page.types";
import { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";

interface HistoryItemProps {
  historyItem: IPageHistory;
  index: number;
  onSelect: (id: string, index: number) => void;
  onHover?: (id: string, index: number) => void;
  onHoverEnd?: () => void;
  isActive: boolean;
  compareMode: boolean;
  isChecked: boolean;
  isCheckboxDisabled: boolean;
  canCompare: boolean;
  onToggleCompare: (id: string) => void;
  onStartCompare: (id: string) => void;
  onRestore?: (id: string, index: number) => void;
}

const HistoryItem = memo(function HistoryItem({
  historyItem,
  index,
  onSelect,
  onHover,
  onHoverEnd,
  isActive,
  compareMode,
  isChecked,
  isCheckboxDisabled,
  canCompare,
  onToggleCompare,
  onStartCompare,
  onRestore,
}: HistoryItemProps) {
  const { t } = useTranslation();
  const date = formattedDate(new Date(historyItem.createdAt));

  const handleClick = useCallback(() => {
    if (compareMode) {
      onToggleCompare(historyItem.id);
    } else {
      onSelect(historyItem.id, index);
    }
  }, [compareMode, onToggleCompare, onSelect, historyItem.id, index]);

  const handleMouseEnter = useCallback(() => {
    onHover?.(historyItem.id, index);
  }, [onHover, historyItem.id, index]);

  return (
    <div
      className={clsx(classes.history, { [classes.active]: isActive })}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={onHoverEnd}
    >
      {compareMode && (
        <Checkbox
          size="xs"
          className={classes.compareCheckbox}
          checked={isChecked}
          disabled={isCheckboxDisabled}
          onChange={() => onToggleCompare(historyItem.id)}
          aria-label={t("Select version from {{date}}", { date })}
        />
      )}

      <UnstyledButton
        aria-current={isActive || undefined}
        onClick={handleClick}
        className={classes.historyButton}
      >
        <Text span size="sm" fw={500} pe={compareMode ? 0 : 30}>
          {date}
        </Text>
        <HistoryContributors history={historyItem} />
      </UnstyledButton>

      {!compareMode && (
        <Menu shadow="md" width={180} position="bottom-end">
          <Menu.Target>
            <ActionIcon
              variant="subtle"
              color="gray"
              className={classes.itemMenu}
              aria-label={t("Version actions for {{date}}", { date })}
              onClick={(e) => e.stopPropagation()}
            >
              <IconDots size={18} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item
              disabled={!canCompare}
              onClick={() => onStartCompare(historyItem.id)}
              leftSection={<IconArrowsDiff size={16} />}
            >
              {t("Compare")}
            </Menu.Item>
            {onRestore && (
              <Menu.Item
                onClick={() => onRestore(historyItem.id, index)}
                leftSection={<IconRestore size={16} />}
              >
                {t("Restore")}
              </Menu.Item>
            )}
          </Menu.Dropdown>
        </Menu>
      )}
    </div>
  );
});

export default HistoryItem;
