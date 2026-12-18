import { Fragment, type Node } from '@tiptap/pm/model';
import { tableGrid } from './table-grid';

const invalidGrid =
  'Every table row must fill the same visual columns. Use positive whole spans that fit within the table and nonnegative whole pixel widths that agree within each column.';
const splitRowspan =
  'This edit would split a vertically merged cell or change the rows that share it. Include all rows of the merge using ref and endRef, and place them outside other merged groups.';

export function tableGeometryError(table: Node): string | undefined {
  if (table.type.spec.tableRole === 'table' && !tableGrid(table))
    return invalidGrid;
}

function sameRowSpans(before: Node, after: Node): boolean {
  return (
    before.childCount === after.childCount &&
    after.children.every((cell, index) => {
      const previous = before.child(index).attrs;
      return (
        previous.colspan === cell.attrs.colspan &&
        previous.rowspan === cell.attrs.rowspan
      );
    })
  );
}

function changedRange(before: readonly Node[], after: readonly Node[]) {
  let from = 0;
  let oldEnd = before.length;
  let newEnd = after.length;
  while (from < oldEnd && from < newEnd && before[from].eq(after[from])) from++;
  while (
    oldEnd > from &&
    newEnd > from &&
    before[oldEnd - 1].eq(after[newEnd - 1])
  ) {
    oldEnd--;
    newEnd--;
  }
  return { from, oldEnd, newEnd };
}

// Row moves carry physical cells. A cut through a rowspan can reassign values even in a rectangular result.
export function tableRowSpliceError(
  table: Node,
  from: number,
  to: number,
  rows: readonly Node[],
): string | undefined {
  if (
    table.type.spec.tableRole !== 'table' ||
    rows.some((row) => row.type.spec.tableRole !== 'row')
  )
    return;
  if (
    to - from === rows.length &&
    rows.every((row, i) => sameRowSpans(table.child(from + i), row))
  )
    return;
  const entireTable = from === 0 && to === table.childCount;
  const grid = tableGrid(table);
  if (!grid && !entireTable) return invalidGrid;
  if (
    [from, to].some((edge) => grid?.rows[edge]?.some((cell) => cell.row < edge))
  )
    return splitRowspan;
  if (!rows.length) return;
  if (
    rows.some((row, offset) =>
      row.children.some((cell) => cell.attrs.rowspan > rows.length - offset),
    )
  )
    return splitRowspan;
  const newRows = table.copy(Fragment.fromArray(rows));
  const inserted = tableGrid(newRows);
  if (!inserted || (!entireTable && inserted.width !== grid.width))
    return invalidGrid;
  if (rows.length === to - from) {
    const oldRows = table.copy(
      Fragment.fromArray(table.children.slice(from, to)),
    );
    return changedSpanOwner(oldRows, newRows);
  }
}

// A whole-table rewrite can move a rowspan while leaving its continuation row's physical cells untouched.
function tableReplacementError(after: Node, before?: Node): string | undefined {
  const error = tableGeometryError(after);
  if (error || !before || !tableGrid(before)) return error;
  if (before.childCount === after.childCount)
    return changedSpanOwner(before, after);
  const { from, oldEnd, newEnd } = changedRange(
    before.children,
    after.children,
  );
  return tableRowSpliceError(
    before,
    from,
    oldEnd,
    after.children.slice(from, newEnd),
  );
}

function changedSpanOwner(before: Node, after: Node): string | undefined {
  const previous = tableGrid(before);
  const next = tableGrid(after);
  if (!previous || !next) return;
  for (const [row, physical] of after.children.entries()) {
    if (!sameRowSpans(before.child(row), physical)) continue;
    const prior = previous.rows[row].filter((cell) => cell.row < row);
    const current = next.rows[row].filter((cell) => cell.row < row);
    if (
      prior.length !== current.length ||
      current.some(
        (cell, i) =>
          cell.row !== prior[i].row ||
          cell.index !== prior[i].index ||
          cell.column !== prior[i].column ||
          cell.node.attrs.colspan !== prior[i].node.attrs.colspan,
      )
    )
      return splitRowspan;
  }
}

// Existing equal subtrees, including legacy tables, can pass through a replacement verbatim.
export function tableContentError(
  nodes: readonly Node[],
  source: readonly Node[] = [],
  changedTables?: Set<Node>,
): string | undefined {
  const { from, oldEnd, newEnd } = changedRange(source, nodes);
  for (let i = from; i < newEnd; i++) {
    const node = nodes[i];
    const before =
      i < oldEnd && source[i].type === node.type ? source[i] : undefined;
    if (before && node.eq(before)) continue;
    if (node.type.spec.tableRole === 'table') {
      const error = tableReplacementError(node, before);
      if (error) return error;
      changedTables?.add(node);
    }
    if (!node.isLeaf && !node.inlineContent) {
      const nested = tableContentError(
        node.children,
        before?.children,
        changedTables,
      );
      if (nested) return nested;
    }
  }
}
