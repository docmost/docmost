import { Badge, type BadgeProps } from "@mantine/core";
import cx from "clsx";
import type { LyStatusColor } from "@/theme/layered/tokens";
import { statusPillColors } from "./status-pill.utils";
import classes from "./status-pill.module.css";

export interface StatusPillProps
  extends Omit<
    BadgeProps,
    | "children"
    | "color"
    | "variant"
    | "size"
    | "radius"
    | "gradient"
    | "circle"
    | "autoContrast"
    | "leftSection"
    | "classNames"
    | "vars"
  > {
  color: LyStatusColor;
  // The status in words: a status never shows by color alone.
  children: string;
}

// An item's state (verification, invite, license, destination status) as a colored pill with a dot.
export function StatusPill({ color, children, className, ...others }: StatusPillProps) {
  const colors = statusPillColors(color);

  return (
    <Badge
      {...others}
      className={cx(classes.root, className)}
      classNames={{ section: classes.section }}
      vars={() => ({ root: { "--badge-bg": colors.background, "--badge-color": colors.color } })}
      leftSection={<span className={classes.dot} aria-hidden="true" />}
    >
      {children}
    </Badge>
  );
}
