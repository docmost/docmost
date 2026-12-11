import { ReactNode } from "react";
import { Group, Paper } from "@mantine/core";
import clsx from "clsx";
import classes from "@/ee/analytics/styles/analytics.module.css";

type AnalyticsCardProps = {
  title?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyless?: boolean;
};

export function AnalyticsCard({
  title,
  action,
  children,
  className,
  bodyless,
}: AnalyticsCardProps) {
  return (
    <Paper component="section" withBorder className={clsx(classes.card, className)}>
      {bodyless ? (
        children
      ) : (
        <div className={classes.cardBody}>
          {(title || action) && (
            <Group justify="space-between" mb="sm" gap="xs" wrap="nowrap">
              {title && <h3 className={classes.cardTitle}>{title}</h3>}
              {action}
            </Group>
          )}
          {children}
        </div>
      )}
    </Paper>
  );
}
