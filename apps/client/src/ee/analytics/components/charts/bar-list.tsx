import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { type TablerIcon } from "@tabler/icons-react";
import classes from "@/ee/analytics/styles/analytics.module.css";
import { formatCount } from "@/ee/analytics/lib/analytics-format";
import { EmptyState } from "@/components/ui/empty-state";

export type BarListItem = {
  key: string;
  label: string;
  value: number;
  icon?: ReactNode;
  href?: string;
  title?: string;
};

type BarListProps = {
  items: BarListItem[];
  emptyIcon: TablerIcon;
  emptyText: string;
  valueLabel: (value: number) => string;
};

export function BarListValueHeader({ children }: { children: string }) {
  return (
    <span className={classes.barValueHeader} aria-hidden>
      {children}
    </span>
  );
}

export function BarList({ items, emptyIcon, emptyText, valueLabel }: BarListProps) {
  if (items.length === 0) {
    return <EmptyState compact icon={emptyIcon} title={emptyText} />;
  }

  const max = Math.max(...items.map((item) => item.value), 1);

  return (
    <div className={classes.barList}>
      {items.map((item) => {
        const body = (
          <>
            <span
              className={classes.barFill}
              style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }}
            />
            <span className={classes.barLabel}>
              {item.icon}
              <span className={classes.barLabelText}>{item.label}</span>
            </span>
            <span
              className={classes.barValue}
              aria-label={valueLabel(item.value)}
            >
              {formatCount(item.value)}
            </span>
          </>
        );

        return item.href ? (
          <Link
            key={item.key}
            to={item.href}
            className={classes.barRow}
            title={item.title ?? item.label}
          >
            {body}
          </Link>
        ) : (
          <div key={item.key} className={classes.barRow} title={item.title}>
            {body}
          </div>
        );
      })}
    </div>
  );
}
