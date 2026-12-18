import { Fragment, type Node } from '@tiptap/pm/model';
import { cellAtColumn, tableGrid } from './table-grid';

export function columnReorderHint(nodes: readonly Node[]): string {
  const table = nodes.length === 1 && nodes[0].type.spec.tableRole === 'table';
  const rows =
    nodes.length > 0 &&
    nodes.every((node) => node.type.spec.tableRole === 'row');
  return table || rows
    ? ' If you are moving columns, use reorder_columns with the table ref from the page read.'
    : '';
}

function preservesWidths(
  cell: Node,
  order: readonly number[],
  start: number,
  left: number,
): boolean {
  const { colspan, colwidth } = cell.attrs;
  if (colspan === 1 || !colwidth?.length) return true;
  for (let i = 0; i < colspan; i++)
    if ((colwidth[order[start + i] - left] ?? 0) !== (colwidth[i] ?? 0))
      return false;
  return true;
}

export function reorderTableColumns(
  table: Node,
  order: readonly number[],
): { table: Node; rows: number[][] } | { error: string; code: string } {
  if (table.type.spec.tableRole !== 'table')
    return { code: 'invalid_table', error: 'Use the ref of a native table.' };
  const invalidTable = {
    code: 'invalid_table',
    error: 'The table must have a rectangular grid with valid cell spans and consistent column widths.',
  };
  const grid = tableGrid(table);
  if (!grid) return invalidTable;
  const { width } = grid;
  if (
    !Array.isArray(order) ||
    order.length !== width ||
    new Set(order).size !== width ||
    Array.from(order).some(
      (column) => !Number.isInteger(column) || column < 1 || column > width,
    )
  )
    return {
      code: 'invalid_column_order',
      error: `List each visual column from 1 to ${width} exactly once.`,
    };

  const rows: number[][] = [];
  const reordered: Node[] = [];
  for (const [rowIndex, row] of table.children.entries()) {
    const visual = grid.rows[rowIndex];
    const indices: number[] = [];
    const cells: Node[] = [];
    for (let i = 0; i < width; ) {
      const entry = cellAtColumn(visual, order[i]);
      if (entry.row !== rowIndex) {
        i++;
        continue;
      }
      const cell = entry.node;
      const end = i + cell.attrs.colspan;
      if (
        end > width ||
        order
          .slice(i, end)
          .some(
            (column) =>
              column < entry.column ||
              column >= entry.column + cell.attrs.colspan,
          )
      )
        return {
          code: 'split_merged_cell',
          error: `Keep the columns of the merged cell in row ${rowIndex + 1} together.`,
        };
      if (!preservesWidths(cell, order, i, entry.column))
        return {
          code: 'merged_cell_widths',
          error: `Keep the widths in their original order within the merged cell in row ${rowIndex + 1}.`,
        };
      indices.push(entry.index);
      cells.push(cell);
      i += cell.attrs.colspan;
    }
    rows.push(indices);
    const changed = indices.some((index, i) => index !== i);
    reordered.push(changed ? row.copy(Fragment.fromArray(cells)) : row);
  }
  const changed = reordered.some((row, i) => row !== table.child(i));
  return {
    table: changed ? table.copy(Fragment.fromArray(reordered)) : table,
    rows,
  };
}
