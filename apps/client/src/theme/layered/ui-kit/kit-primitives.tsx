import type { ReactNode } from "react";
import { rem, Text, Title } from "@mantine/core";
import cx from "clsx";
import classes from "./ui-kit.module.css";

// Value of data-ly-force: everything inside shows its hover and/or focus styles (force-states.ts).
export type ForcedState = "hover" | "focus" | "hover focus";

interface KitSectionProps {
  id: string;
  title: string;
  step: string;
  children: ReactNode;
}

export function KitSection({ id, title, step, children }: KitSectionProps) {
  const titleId = `${id}-title`;
  return (
    <section id={id} aria-labelledby={titleId} className={classes.section}>
      <div className={classes.sectionHeader}>
        <Title order={2} size="h3" id={titleId}>
          {title}
        </Title>
        <Text size="sm" c="dimmed">
          {step}
        </Text>
      </div>
      {children}
    </section>
  );
}

interface KitGroupProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}

export function KitGroup({ title, description, children }: KitGroupProps) {
  return (
    <div className={classes.group}>
      <Title order={3} size="h5">
        {title}
      </Title>
      {description && (
        <Text size="sm" c="dimmed" className={classes.groupDescription}>
          {description}
        </Text>
      )}
      {children}
    </div>
  );
}

export interface KitCell {
  label: string;
  force?: ForcedState;
  node: ReactNode;
}

// One instance per state, each with a visible caption.
export function StateGrid({ cells }: { cells: KitCell[] }) {
  return (
    <div className={classes.scroll}>
      <div className={classes.stateGrid}>
        {cells.map(({ label, force, node }) => (
          <figure key={label} className={classes.cell}>
            <div data-ly-force={force}>{node}</div>
            <figcaption className={classes.caption}>{label}</figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}

export interface KitColumn {
  label: string;
  force?: ForcedState;
}

export interface KitRow {
  key: string;
  label: ReactNode;
  // One per column; null marks a state the component does not have.
  cells: ReactNode[];
}

// Rows (variants, sizes or components) by columns (states).
export function KitMatrix({
  label,
  rowHeader,
  columns,
  rows,
}: {
  label: string;
  rowHeader: string;
  columns: KitColumn[];
  rows: KitRow[];
}) {
  return (
    <div className={classes.scroll}>
      <table className={classes.matrix} aria-label={label}>
        <thead>
          <tr>
            <th scope="col">{rowHeader}</th>
            {columns.map((column) => (
              <th key={column.label} scope="col">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              {columns.map((column, index) => (
                <td key={column.label} data-ly-force={column.force}>
                  {row.cells[index] ?? <span className={classes.caption}>n/a</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

interface OverlayFrameProps {
  label: string;
  height: number;
  width?: number;
  // Contains an inline Modal: clips it and anchors its fixed positioning to the frame.
  modal?: boolean;
  children: ReactNode;
}

export function OverlayFrame({ label, height, width, modal, children }: OverlayFrameProps) {
  return (
    <figure className={classes.frame}>
      <div
        className={cx(classes.frameBody, modal && classes.modalFrame)}
        style={{ height: rem(height), width: width ? rem(width) : undefined }}
      >
        {children}
      </div>
      <figcaption className={classes.caption}>{label}</figcaption>
    </figure>
  );
}
