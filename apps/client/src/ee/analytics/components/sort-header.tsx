import { Table } from "@mantine/core";
import { IconArrowDown, IconArrowUp } from "@tabler/icons-react";
import classes from "@/ee/analytics/styles/analytics.module.css";
import { SortOrder } from "@/ee/analytics/hooks/use-table-sort";

type SortHeaderProps = {
  label: string;
  description?: string;
  active: boolean;
  order: SortOrder;
  onSort: () => void;
  align?: "left" | "right";
};

export function SortHeader({
  label,
  description,
  active,
  order,
  onSort,
  align = "right",
}: SortHeaderProps) {
  const Icon = order === "asc" ? IconArrowUp : IconArrowDown;

  return (
    <Table.Th
      ta={align}
      aria-sort={active ? (order === "asc" ? "ascending" : "descending") : "none"}
    >
      <button
        type="button"
        className={classes.sortHeader}
        onClick={onSort}
        title={description}
      >
        {label}
        {active && (
          <Icon
            size={12}
            stroke={2}
            aria-hidden
            className={classes.sortIcon}
            data-align={align}
          />
        )}
      </button>
    </Table.Th>
  );
}
