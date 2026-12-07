import { Badge, type BadgeProps } from "@mantine/core";
import { IconEyeOff } from "@tabler/icons-react";
import cx from "clsx";
import { docmostColorVar } from "@/theme/css-variables";
import classes from "./tag.module.css";

export type TagVariant = "neutral" | "internal";

export interface TagProps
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
    | "vars"
  > {
  // Internal marks content only some people can see.
  variant?: TagVariant;
  children: string;
}

// Docmost colors in light, Mantine's gray or yellow light Badge in dark.
const TAG_COLORS: Record<TagVariant, { background: string; color: string }> = {
  neutral: {
    background: docmostColorVar("hoverGhost", "var(--mantine-color-gray-light)"),
    color: docmostColorVar("textSecondary", "var(--mantine-color-gray-light-color)"),
  },
  internal: {
    background: "var(--docmost-status-yellow-bg, var(--mantine-color-yellow-light))",
    color: "var(--docmost-status-yellow-text, var(--mantine-color-yellow-light-color))",
  },
};

// A short label on an item, such as "Archived" or the space a search result is in.
export function Tag({ variant = "neutral", children, className, ...others }: TagProps) {
  const colors = TAG_COLORS[variant];

  return (
    <Badge
      {...others}
      className={cx(classes.root, className)}
      vars={() => ({ root: { "--badge-bg": colors.background, "--badge-color": colors.color } })}
      leftSection={variant === "internal" ? <IconEyeOff className={classes.icon} aria-hidden="true" /> : undefined}
    >
      {children}
    </Badge>
  );
}
