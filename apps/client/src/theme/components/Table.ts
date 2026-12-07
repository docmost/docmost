import { Table } from "@mantine/core";
import classes from "./Table.module.css";

// Spacing as default props, not vars, so a spacing prop still wins; the module adds the header and 20px edges.
export const tableTheme = Table.extend({
  defaultProps: {
    highlightOnHover: true,
    withRowBorders: true,
    withTableBorder: false,
    tabularNums: true,
    verticalSpacing: "var(--docmost-space-cell)",
    horizontalSpacing: "var(--docmost-space-cell)",
  },
  classNames: (_theme, props) => {
    if (props.unstyled) return {};
    return {
      table: classes.table,
      thead: classes.thead,
      th: classes.th,
      td: classes.td,
    };
  },
});
