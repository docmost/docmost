import { createTheme, DEFAULT_THEME, MantineProvider, mergeMantineTheme, Table } from "@mantine/core";
import type { TableProps } from "@mantine/core";
import { cleanup, render, screen } from "@testing-library/react";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { layeredTable } from "./Table";
import classes from "./Table.module.css";

const theme = mergeMantineTheme(DEFAULT_THEME, createTheme({}));
const parts = ["table", "thead", "th", "td"] as const;

beforeAll(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(cleanup);
afterAll(() => vi.unstubAllGlobals());

function renderTable(props: TableProps = {}) {
  render(
    <MantineProvider env="test" theme={createTheme({ components: { Table: layeredTable } })}>
      <Table {...props}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Space</Table.Th>
            <Table.Th>Updated</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          <Table.Tr>
            <Table.Td>Engineering</Table.Td>
            <Table.Td>Dec 1, 2026</Table.Td>
          </Table.Tr>
        </Table.Tbody>
      </Table>
    </MantineProvider>,
  );
  return {
    table: screen.getByRole("table"),
    header: screen.getByRole("columnheader", { name: "Space" }),
    row: screen.getByRole("row", { name: /Engineering/ }),
    cell: screen.getByRole("cell", { name: "Engineering" }),
  };
}

describe("layeredTable", () => {
  it("defaults to row hover and borders, no outer border, tabular numerals and the 12px cell spacing", () => {
    expect(layeredTable.defaultProps).toEqual({
      highlightOnHover: true,
      withRowBorders: true,
      withTableBorder: false,
      tabularNums: true,
      verticalSpacing: "var(--ly-space-cell)",
      horizontalSpacing: "var(--ly-space-cell)",
    });
  });

  it("styles the table, header and cells except when unstyled, and sets no vars", () => {
    expect(layeredTable.classNames(theme, {}, undefined)).toEqual(
      Object.fromEntries(parts.map((part) => [part, classes[part]])),
    );
    expect(layeredTable.classNames(theme, { unstyled: true }, undefined)).toEqual({});
    expect(layeredTable.vars).toBeUndefined();
  });

  it("renders a plain Table with the defaults and the module classes", () => {
    const { table, header, row, cell } = renderTable();
    expect(table.classList.contains(classes.table)).toBe(true);
    expect(table.style.getPropertyValue("--table-vertical-spacing")).toBe("var(--ly-space-cell)");
    expect(table.style.getPropertyValue("--table-horizontal-spacing")).toBe("var(--ly-space-cell)");
    expect(table.hasAttribute("data-tabular-nums")).toBe(true);
    expect(table.hasAttribute("data-with-table-border")).toBe(false);
    expect(row.hasAttribute("data-hover")).toBe(true);
    expect(row.hasAttribute("data-with-row-border")).toBe(true);
    expect(header.classList.contains(classes.th)).toBe(true);
    expect(header.closest("thead")?.classList.contains(classes.thead)).toBe(true);
    expect(cell.classList.contains(classes.td)).toBe(true);
  });

  it("keeps explicit spacing, hover and border props", () => {
    const { table, row } = renderTable({
      verticalSpacing: "xs",
      highlightOnHover: false,
      withTableBorder: true,
      withRowBorders: false,
    });
    expect(table.style.getPropertyValue("--table-vertical-spacing")).toBe("var(--mantine-spacing-xs)");
    expect(table.style.getPropertyValue("--table-horizontal-spacing")).toBe("var(--ly-space-cell)");
    expect(table.hasAttribute("data-with-table-border")).toBe(true);
    expect(row.hasAttribute("data-hover")).toBe(false);
    expect(row.hasAttribute("data-with-row-border")).toBe(false);
  });

  it("leaves an unstyled Table without the module classes", () => {
    const { table, header, cell } = renderTable({ unstyled: true });
    for (const element of [table, header, cell]) {
      expect(parts.some((part) => element.classList.contains(classes[part]))).toBe(false);
    }
  });
});
