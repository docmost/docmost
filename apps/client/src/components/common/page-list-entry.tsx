import { ReactNode } from "react";
import { Text, UnstyledButton } from "@mantine/core";
import { Link } from "react-router-dom";
import { PageListIcon } from "@/components/common/page-list-icon";
import rowClasses from "@/components/ui/clickable-table-row.module.css";
import classes from "./page-list-entry.module.css";

type PageListEntryProps = {
  to: string;
  title: string;
  icon?: string | null;
  isBase?: boolean;
  meta: ReactNode;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
};

export function PageListEntry({
  to,
  title,
  icon,
  isBase,
  meta,
  onMouseEnter,
  onMouseLeave,
}: PageListEntryProps) {
  return (
    <div className={classes.entry}>
      <span className={classes.icon}>
        <PageListIcon icon={icon} isBase={isBase} />
      </span>
      <UnstyledButton
        className={rowClasses.link}
        component={Link}
        to={to}
        onMouseEnter={onMouseEnter}
        onMouseLeave={onMouseLeave}
      >
        <Text fw={500} size="sm" lineClamp={1}>
          {title}
        </Text>
      </UnstyledButton>
      {/* outside the link so links and cards in it never open the page */}
      <Text c="dimmed" size="xs" className={classes.meta}>
        {meta}
      </Text>
    </div>
  );
}
