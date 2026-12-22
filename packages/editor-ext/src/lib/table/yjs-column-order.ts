import * as Y from 'yjs';
import { getFootnoteOrder } from '../footnotes/yjs-footnote-order';
import { isCellSpan } from './utils/cell-span';
import {
  footnoteOrderAttribute,
  invalidateFootnotes,
  numberFootnote,
} from '../footnotes/yjs-footnote-layout';
import {
  attribute,
  cellSpan,
  permutation,
  rowBasis,
  rowState,
  saveTableColumns,
  stampedRowOrigins,
  tableColumns,
  tableLayout,
  type LayoutElement,
} from './yjs-table-layout';

const idAttribute = 'docmostColumnId';
type TableRow = Y.XmlElement<any>;
type RowOrder = {
  children(physical?: Y.XmlElement[]): Y.XmlElement[];
  get(index: number): Y.XmlElement | undefined;
  insert(index: number, elements: Y.XmlElement[]): void;
  delete(index: number, count: number): void;
};

export function isColumnOrderAttribute(nodeName: string, key: string): boolean {
  return (
    (nodeName === 'table' && key === tableColumns) ||
    (nodeName === 'tableRow' && key === rowBasis) ||
    ((nodeName === 'tableCell' || nodeName === 'tableHeader') &&
      key === idAttribute)
  );
}

function isTableRow(row: Y.XmlFragment): row is TableRow {
  return row.doc != null && (row as Y.XmlElement).nodeName === 'tableRow';
}

function isCell(element: Y.XmlElement): boolean {
  return (
    element?.nodeName === 'tableCell' || element?.nodeName === 'tableHeader'
  );
}

function cellId(cell: Y.XmlElement): string {
  const id = Y.createRelativePositionFromTypeIndex(cell, 0, -1).type;
  return `${id.client}:${id.clock}`;
}

function identities(physical: Y.XmlElement[], snapshot?: Y.Snapshot) {
  const ids = new Map(physical.map((cell) => [cell, cellId(cell)]));
  const live = new Map(Array.from(ids, ([cell, key]) => [key, cell]));
  for (const cell of physical) {
    const key = snapshot
      ? Y.typeMapGetSnapshot(cell, idAttribute, snapshot)
      : cell.getAttribute(idAttribute);
    if (typeof key === 'string' && /^\d+:\d+$/.test(key) && !live.has(key)) {
      live.set(key, cell);
      ids.set(cell, key);
    }
  }
  return { ids, live };
}

function visualOrder(
  physical: Y.XmlElement[],
  keys: unknown,
  snapshot?: Y.Snapshot,
): Y.XmlElement[] {
  if (!Array.isArray(keys) || !keys.length) return physical;
  const { live } = identities(physical, snapshot);
  const positions = new Map<Y.XmlElement, number>();
  for (const key of keys) {
    const cell = live.get(key);
    if (cell && !positions.has(cell)) positions.set(cell, positions.size);
  }
  // Offline insertions follow their physical left neighbor, or stay at the start.
  const leading: Y.XmlElement[] = [];
  const groups: Y.XmlElement[][] = [];
  let group = leading;
  for (const cell of physical) {
    const index = positions.get(cell);
    if (index !== undefined) {
      group = [];
      groups[index] = group;
    }
    group.push(cell);
  }
  return leading.concat(groups.flat());
}

function localCells(
  row: Y.XmlElement,
  snapshot?: Y.Snapshot,
  canonical = false,
  origins?: Map<Y.XmlElement, Y.XmlElement[]>,
): Y.XmlElement[] {
  const physical = (
    snapshot ? Y.typeListToArraySnapshot(row, snapshot) : row.toArray()
  ) as Y.XmlElement[];
  const state = rowState(row, snapshot);
  if (canonical && !state) {
    const basis = attribute(row, rowBasis, snapshot);
    if (!permutation(basis)) return physical;
    let column = 0;
    const ordered: Y.XmlElement[] = [];
    for (const cell of physical) {
      const end = column + cellSpan(cell, 'colspan', snapshot);
      const slots = basis.slice(column, end);
      if (!slots.length) return physical;
      ordered[slots.reduce((left, slot) => Math.min(left, slot)) - 1] = cell;
      column = end;
    }
    if (column === basis.length) return ordered.filter(Boolean);
    const table = tableOf(row);
    origins ??= table && stampedRowOrigins(table, localCells, snapshot);
    return origins?.get(row) ?? physical;
  }
  return visualOrder(
    physical,
    canonical ? state.canonical : state?.cells,
    snapshot,
  );
}

function stableIds(row: Y.XmlElement) {
  const { ids } = identities(row.toArray() as Y.XmlElement[]);
  for (const [cell, id] of ids) {
    if (cell.getAttribute(idAttribute) !== id)
      cell.setAttribute(idAttribute, id);
  }
  return ids;
}

function storeBasis(
  row: LayoutElement,
  columns: number[],
  visual: readonly Y.XmlElement[],
  canonical = localCells(row, undefined, true),
) {
  const ids = stableIds(row);
  row.setAttribute(rowBasis, {
    columns,
    cells: visual.map((cell) => ids.get(cell)),
    canonical: canonical.map((cell) => ids.get(cell)),
  });
}

function tableOf(row: Y.XmlFragment): Y.XmlElement | undefined {
  const parent = row.parent as Y.XmlElement;
  if (parent?.nodeName === 'table') return parent;
}

function validateCells(row: Y.XmlFragment, cells: readonly Y.XmlElement[]) {
  const remaining = new Set(row.toArray());
  for (const cell of cells) {
    if (!isCell(cell) || !remaining.delete(cell))
      throw new RangeError('Expected each cell in this row exactly once.');
  }
  if (remaining.size)
    throw new RangeError('Expected each cell in this row exactly once.');
}

export function setTableColumnOrder(
  table: Y.XmlFragment,
  order: readonly number[],
  orderedRows: ReadonlyMap<Y.XmlElement, readonly Y.XmlElement[]>,
): void {
  const target = table as LayoutElement;
  if (target.nodeName !== 'table' || !target.doc)
    throw new RangeError('Expected an integrated table.');
  const rows = table.toArray() as Y.XmlElement[];
  const width = (rows[0]?.toArray() as Y.XmlElement[] | undefined)?.reduce(
    (n, cell) => n + cellSpan(cell, 'colspan'),
    0,
  );
  if (width !== order.length)
    throw new RangeError('Expected each visual column exactly once.');
  if (rows.length !== orderedRows.size)
    throw new RangeError('Expected each table row exactly once.');
  for (const row of rows) {
    const supplied = orderedRows.get(row);
    if (!supplied)
      throw new RangeError('Expected each table row exactly once.');
    validateCells(row, supplied);
  }
  if (order.every((column, i) => column === i + 1)) return;
  const before = tableLayout(target, localCells)?.columns;
  const origins = stampedRowOrigins(target, localCells);
  saveTableColumns(
    target,
    order,
    (row, next) =>
      storeBasis(row, next, orderedRows.get(row), origins?.get(row)),
    before,
  );
}

export function prepareTableRowInsert(
  table: Y.XmlFragment,
  elements: Y.XmlElement[],
): void {
  if ((table as Y.XmlElement).nodeName !== 'table') return;
  const layout = tableLayout(table as Y.XmlElement, localCells);
  if (layout)
    for (const row of elements)
      if (row.nodeName === 'tableRow' && !row.doc)
        (row as LayoutElement).setAttribute(rowBasis, layout.columns);
}

function invalidateTableRows(
  changed: Map<Y.AbstractType<any>, Set<string | null>>,
  invalidate: (row: Y.XmlElement) => void,
) {
  invalidateFootnotes(changed, invalidate, getTableRowOrder);
  const tables = new Set<Y.XmlElement>();
  for (const [type, keys] of changed) {
    const element = type as Y.XmlElement;
    let table: Y.XmlElement | undefined;
    if (
      element.nodeName === 'table' &&
      (keys.has(null) || keys.has(tableColumns))
    )
      table = element;
    if (
      element.nodeName === 'tableRow' &&
      (keys.has(null) || keys.has(rowBasis))
    )
      table = tableOf(element);
    if (
      isCell(element) &&
      (keys.has('colspan') || keys.has('rowspan') || keys.has('colwidth'))
    )
      table = tableOf(element.parent as Y.XmlFragment);
    if (table?.hasAttribute(tableColumns)) tables.add(table);
  }
  for (const table of tables)
    for (const row of table.toArray() as Y.XmlElement[]) invalidate(row);
}

export function getTableRowOrder(
  row: Y.XmlFragment,
  snapshot?: Y.Snapshot,
): RowOrder | undefined {
  if (!isTableRow(row)) return;
  const table = tableOf(row);
  if (!table || !Array.isArray(attribute(table, tableColumns, snapshot)))
    return;
  const children = (physical?: Y.XmlElement[]): Y.XmlElement[] => {
    const view = tableLayout(table, localCells, snapshot)?.rows?.get(row);
    if (view)
      return physical
        ? visualOrder(physical, view.map(cellId), snapshot)
        : view.slice();
    const cells =
      physical ??
      (snapshot ? Y.typeListToArraySnapshot(row, snapshot) : row.toArray());
    return visualOrder(
      cells as Y.XmlElement[],
      rowState(row, snapshot)?.cells,
      snapshot,
    );
  };

  return {
    children,
    get: (index: number) => children()[index],
    insert(index: number, elements: Y.XmlElement[]): void {
      const current = children();
      if (
        snapshot ||
        !Number.isInteger(index) ||
        index < 0 ||
        index > current.length
      )
        throw new RangeError(
          'Expected an insertion boundary in the live table row.',
        );
      if (
        new Set(elements).size !== elements.length ||
        elements.some((cell) => !isCell(cell) || cell.doc)
      )
        throw new RangeError('Expected new table cells.');
      if (!elements.length) return;
      const columns = tableLayout(table, localCells)?.columns;
      const canonical = columns && localCells(row, undefined, true).map(cellId);
      row.doc.transact(() => {
        row.insertAfter(index === 0 ? null : current[index - 1], elements);
        if (columns)
          storeBasis(
            row,
            columns,
            [...current.slice(0, index), ...elements, ...current.slice(index)],
            visualOrder(row.toArray() as Y.XmlElement[], canonical),
          );
      });
    },
    delete(index: number, count: number): void {
      const physical = row.toArray() as Y.XmlElement[];
      const current = children(physical);
      if (
        snapshot ||
        !Number.isInteger(index) ||
        !Number.isInteger(count) ||
        index < 0 ||
        count < 0 ||
        index + count > current.length
      )
        throw new RangeError('Expected a cell range in the live table row.');
      if (!count) return;
      const removed = new Set(current.slice(index, index + count));
      const columns = tableLayout(table, localCells)?.columns;
      const canonical =
        columns &&
        localCells(row, undefined, true).filter((cell) => !removed.has(cell));
      row.doc.transact(() => {
        for (let end = physical.length; end > 0; ) {
          let start = end;
          while (start > 0 && removed.has(physical[start - 1])) start--;
          if (start < end) row.delete(start, end - start);
          end = start - 1;
        }
        const remaining = current.filter((cell) => !removed.has(cell));
        if (columns) storeBasis(row, columns, remaining, canonical);
      });
    },
  };
}

export function getPageChildOrder(
  parent: Y.XmlFragment,
  snapshot?: Y.Snapshot,
) {
  if (!(parent instanceof Y.XmlElement) || !parent.doc) return;
  if (parent.nodeName === 'footnotes')
    return getFootnoteOrder(parent, getTableRowOrder, snapshot);
  return getTableRowOrder(parent, snapshot);
}

// order metadata, and spans that no table can use
export function isPageOrderAttribute(
  nodeName: string,
  key: string,
  value: unknown,
) {
  return (
    (nodeName === 'footnotes' && key === footnoteOrderAttribute) ||
    isColumnOrderAttribute(nodeName, key) ||
    ((nodeName === 'tableCell' || nodeName === 'tableHeader') &&
      (key === 'colspan' || key === 'rowspan') &&
      !isCellSpan(key, value))
  );
}

export function numberPageFootnote(
  node: Y.XmlElement,
  attrs: Record<string, unknown>,
  snapshot?: Y.Snapshot,
) {
  if (node.nodeName === 'footnote' || node.nodeName === 'footnoteReference')
    numberFootnote(node, attrs, getTableRowOrder, snapshot);
}

const resolver = Object.assign(getPageChildOrder, {
  isColumnOrderAttribute: isPageOrderAttribute,
  numberFootnote: numberPageFootnote,
  prepareTableRowInsert,
  invalidateTableRows,
});

export function installPageChildOrder(doc: Y.Doc): void {
  Object.assign(doc, { [Symbol.for('docmost.tableColumnOrder')]: resolver });
}

export { installPageChildOrder as installTableColumnOrder };
