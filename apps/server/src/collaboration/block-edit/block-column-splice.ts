import { getTableRowOrder, setTableColumnOrder } from '@docmost/editor-ext';
import * as Y from 'yjs';
import type { ColumnOrderSplice } from './block-edits.types';

export function prepareColumnOrderSplice(
  table: Y.XmlFragment,
  splice: ColumnOrderSplice,
) {
  if (
    !(table instanceof Y.XmlElement) ||
    table.nodeName !== 'table' ||
    table.length !== splice.columnOrder.length
  )
    return;
  const rows = new Map<Y.XmlElement, Y.XmlElement[]>();
  for (const [index, indexes] of splice.columnOrder.entries()) {
    const row = table.get(index);
    if (!(row instanceof Y.XmlElement) || row.nodeName !== 'tableRow') return;
    const cells = getTableRowOrder(row)?.children() ?? row.toArray();
    if (
      cells.length !== row.length ||
      cells.length !== indexes.length ||
      !cells.every(
        (cell): cell is Y.XmlElement =>
          cell instanceof Y.XmlElement &&
          (cell.nodeName === 'tableCell' || cell.nodeName === 'tableHeader'),
      )
    )
      return;
    rows.set(
      row,
      indexes.map((index) => cells[index]),
    );
  }
  return () => setTableColumnOrder(table, splice.order, rows);
}
