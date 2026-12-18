import { Fragment, type Node } from '@tiptap/pm/model';
import { tableGrid, type TableGridCell } from './table-grid';
import type { TableCellWidth } from './block-edits.types';

function inheritedWidths(
  cell: TableGridCell,
  known: ReadonlyMap<number, number>,
): number[] | undefined {
  const { colspan, colwidth } = cell.node.attrs;
  let widths: number[] | undefined;
  for (let i = 0; i < colspan; i++) {
    const value = known.get(cell.column + i);
    if (value === undefined || colwidth?.[i] === value) continue;
    widths ??= colwidth?.slice() ?? new Array<number>(colspan).fill(0);
    while (widths.length < i) widths.push(0);
    widths[i] = value;
  }
  return widths;
}

// The native editor propagates each known column width into cells that leave it unspecified.
export function normalizeTableWidths(doc: Node, tables: ReadonlySet<Node>) {
  const cells: TableCellWidth[] = [];
  if (
    !Array.from(tables).some((table) => tableGrid(table)?.columnWidths.size)
  )
    return { doc, cells };
  const visit = (node: Node, path: number[]): Node => {
    if (node.isLeaf || node.inlineContent) return node;
    let children: Node[] | undefined;
    node.forEach((child, _, i) => {
      const updated = visit(child, [...path, i]);
      if (updated !== child) {
        children ??= node.children.slice();
        children[i] = updated;
      }
    });
    const grid = tables.has(node) && tableGrid(node);
    if (grid && grid.columnWidths.size) {
      for (const [r, row] of grid.rows.entries()) {
        const currentRow = children?.[r] ?? node.child(r);
        let rowCells: Node[] | undefined;
        for (const entry of row) {
          if (entry.row !== r) continue;
          const widths = inheritedWidths(entry, grid.columnWidths);
          if (!widths) continue;
          const cell = currentRow.child(entry.index);
          rowCells ??= currentRow.children.slice();
          rowCells[entry.index] = cell.type.create(
            { ...cell.attrs, colwidth: widths },
            cell.content,
            cell.marks,
          );
          cells.push({ path: [...path, r, entry.index], colwidth: widths });
        }
        if (rowCells) {
          children ??= node.children.slice();
          children[r] = currentRow.copy(Fragment.fromArray(rowCells));
        }
      }
    }
    return children ? node.copy(Fragment.fromArray(children)) : node;
  };
  return { doc: visit(doc, []), cells };
}
