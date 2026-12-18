import type { Node } from '@tiptap/pm/model';

export type TableGridCell = {
  row: number;
  index: number;
  /** One-based left edge in the visual grid. */
  column: number;
  node: Node;
};

type TableGrid = {
  width: number;
  rows: TableGridCell[][];
  columnWidths: ReadonlyMap<number, number>;
};
const grids = new WeakMap<Node, TableGrid | null>();
// A few encoded cells can otherwise represent millions of occupied slots.
const MAX_ADDITIONAL_SLOTS = 1_000_000;
// Native renderers emit one <col> per column. HTML's largest colspan adds 999 columns to one physical cell.
const MAX_ADDITIONAL_COLUMNS_PER_ROW = 999;

// Yield one entry per visible cell, reusing its origin on subsequent rows.
export function* tableGridRows(
  table: Node,
  columnWidths = new Map<number, number>(),
): Generator<TableGridCell[] | null, void> {
  let inherited: TableGridCell[] = [];
  let additionalSlots = 0;
  for (const [row, node] of table.children.entries()) {
    if (node.type.spec.tableRole !== 'row') {
      yield null;
      return;
    }
    const cells: TableGridCell[] = [];
    const next: TableGridCell[] = [];
    let column = 1;
    let index = 0;
    let carried = 0;
    let additionalColumns = 0;
    while (index < node.childCount || carried < inherited.length) {
      const above = inherited[carried];
      let entry: TableGridCell;
      if (above?.column === column) {
        entry = above;
        carried++;
      } else {
        const cell = node.maybeChild(index);
        if (!cell) {
          yield null;
          return;
        }
        const { colspan, rowspan, colwidth } = cell.attrs;
        if (
          !['cell', 'header_cell'].includes(cell.type.spec.tableRole) ||
          !Number.isSafeInteger(colspan) ||
          colspan < 1 ||
          !Number.isSafeInteger(rowspan) ||
          rowspan < 1 ||
          rowspan > table.childCount - row ||
          (colwidth != null &&
            (!Array.isArray(colwidth) || colwidth.length > colspan)) ||
          (above && column + colspan > above.column)
        ) {
          yield null;
          return;
        }
        for (let offset = 0; offset < (colwidth?.length ?? 0); offset++) {
          const value = colwidth[offset];
          const known = columnWidths.get(column + offset);
          if (
            !Number.isSafeInteger(value) ||
            value < 0 ||
            (value > 0 && known !== undefined && known !== value)
          ) {
            yield null;
            return;
          }
          if (value > 0) columnWidths.set(column + offset, value);
        }
        additionalSlots += colspan * rowspan - 1;
        if (additionalSlots > MAX_ADDITIONAL_SLOTS) {
          yield null;
          return;
        }
        entry = { row, index, column, node: cell };
        index++;
      }
      additionalColumns += entry.node.attrs.colspan - 1;
      if (additionalColumns > MAX_ADDITIONAL_COLUMNS_PER_ROW) {
        yield null;
        return;
      }
      cells.push(entry);
      if (entry.row + entry.node.attrs.rowspan > row + 1) next.push(entry);
      column += entry.node.attrs.colspan;
    }
    yield cells;
    inherited = next;
  }
}

export function tableRowWidth(cells: readonly TableGridCell[] | null): number {
  const last = cells?.[cells.length - 1];
  return last ? last.column + last.node.attrs.colspan - 1 : 0;
}

export function tableGrid(table: Node): TableGrid | undefined {
  if (table?.type.spec.tableRole !== 'table') return;
  const cached = grids.get(table);
  if (cached !== undefined) return cached ?? undefined;
  const rows: TableGridCell[][] = [];
  const columnWidths = new Map<number, number>();
  let width: number | undefined;
  for (const row of tableGridRows(table, columnWidths)) {
    const rowWidth = tableRowWidth(row);
    width ??= rowWidth;
    if (!rowWidth || rowWidth !== width) {
      grids.set(table, null);
      return;
    }
    rows.push(row);
  }
  if (!width) return;
  const grid = { width, rows, columnWidths };
  grids.set(table, grid);
  return grid;
}

export function tableForRow(doc: Node, rowPath: number[]): Node {
  return rowPath
    .slice(0, -1)
    .reduce((parent, index) => parent.child(index), doc);
}

export function cellAtColumn(cells: readonly TableGridCell[], column: number) {
  let low = 0;
  let high = cells.length - 1;
  while (low <= high) {
    const mid = (low + high) >>> 1;
    const cell = cells[mid];
    if (column < cell.column) high = mid - 1;
    else if (column >= cell.column + cell.node.attrs.colspan) low = mid + 1;
    else return cell;
  }
}
