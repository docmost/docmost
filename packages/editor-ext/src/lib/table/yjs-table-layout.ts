import * as Y from 'yjs';
import {
  tableLayoutReadCache,
  type TableLayout as Layout,
} from './yjs-table-layout-read';
import { isCellSpan } from './utils/cell-span';

export const tableColumns = 'docmostTableColumns';
export const rowBasis = 'docmostColumnBasis';
export type LayoutElement = Y.XmlElement<any>;
export type RowState = {
  columns: number[];
  cells: string[];
  canonical: string[];
};
export function rowState(
  row: Y.XmlElement,
  snapshot?: Y.Snapshot,
): RowState | undefined {
  const value = attribute(row, rowBasis, snapshot) as RowState;
  if (
    value &&
    permutation(value.columns) &&
    Array.isArray(value.cells) &&
    Array.isArray(value.canonical)
  )
    return value;
}

type RowCells = Map<Y.XmlElement, Y.XmlElement[]>;
type Cells = (
  row: Y.XmlElement,
  snapshot?: Y.Snapshot,
  canonical?: boolean,
  origins?: RowCells,
) => Y.XmlElement[];
type CellSpan = { cell: Y.XmlElement; columns: number[] };
const caches = new WeakMap<Y.Doc, { tables: WeakMap<Y.XmlElement, Layout> }>();
// each reorder saves its order in every row, so only offline edits leave others behind
const maxSavedOrders = 20;

export function attribute(
  element: Y.XmlElement,
  key: string,
  snapshot?: Y.Snapshot,
): unknown {
  return snapshot
    ? Y.typeMapGetSnapshot(element, key, snapshot)
    : element.getAttribute(key);
}

export function cellSpan(
  cell: Y.XmlElement,
  name: 'colspan' | 'rowspan',
  snapshot?: Y.Snapshot,
): number {
  const span = attribute(cell, name, snapshot);
  return isCellSpan(name, span) ? span : 1;
}

const identity = (width: number) =>
  Array.from({ length: width }, (_, i) => i + 1);
const same = (a: number[], b: number[]) =>
  a.length === b.length && a.every((n, i) => n === b[i]);

export function permutation(value: unknown): value is number[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((n) => Number.isInteger(n) && n > 0 && n <= value.length) &&
    new Set(value).size === value.length
  );
}

function placeRows(
  grid: Map<Y.XmlElement, CellSpan[]>,
  order: number[],
  snapshot?: Y.Snapshot,
) {
  const positions: number[] = [];
  order.forEach((column, i) => {
    positions[column] = i;
  });
  const result: RowCells = new Map();
  for (const [row, spans] of grid) {
    const cells: Y.XmlElement[] = [];
    for (const { cell, columns } of spans) {
      let left = positions[columns[0]],
        right = left;
      for (const column of columns) {
        left = Math.min(left, positions[column]);
        right = Math.max(right, positions[column]);
      }
      if (right - left + 1 !== columns.length) return;
      if (columns.length > 1) {
        const widths = attribute(cell, 'colwidth', snapshot);
        if (
          Array.isArray(widths) &&
          columns.some(
            (column, i) =>
              (widths[i] ?? 0) !== (widths[positions[column] - left] ?? 0),
          )
        )
          return;
      }
      cells[left] = cell;
    }
    result.set(row, cells.filter(Boolean));
  }
  return result;
}

function sourceBases(
  rows: Y.XmlElement[],
  original: number[],
  snapshot?: Y.Snapshot,
) {
  return rows.map((row) => {
    const value =
      rowState(row, snapshot)?.columns ?? attribute(row, rowBasis, snapshot);
    return permutation(value) && value.length === original.length
      ? value
      : original;
  });
}

function sourceGrid(
  rows: Y.XmlElement[],
  bases: number[][],
  localCells: Cells,
  snapshot?: Y.Snapshot,
) {
  const grid = new Map<Y.XmlElement, CellSpan[]>();
  const occupiedUntil: number[] = [];
  for (const [r, row] of rows.entries()) {
    const basis = bases[r];
    const cells: CellSpan[] = [];
    let start = 0;
    for (const cell of localCells(row, snapshot)) {
      const colspan = cellSpan(cell, 'colspan', snapshot);
      const rowspan = cellSpan(cell, 'rowspan', snapshot);
      while (start < basis.length && occupiedUntil[basis[start]] > r) start++;
      if (start + colspan > basis.length) return;
      const columns = basis.slice(start, start + colspan);
      if (columns.some((column) => occupiedUntil[column] > r)) return;
      for (const column of columns) occupiedUntil[column] = r + rowspan;
      cells.push({ cell, columns });
      start += colspan;
    }
    if (basis.some((column) => !(occupiedUntil[column] > r))) return;
    grid.set(row, cells);
  }
  return grid;
}

export function stampedRowOrigins(
  table: Y.XmlElement,
  localCells: Cells,
  snapshot?: Y.Snapshot,
) {
  const target = attribute(table, tableColumns, snapshot);
  if (!permutation(target)) return;
  const rows = (
    snapshot ? Y.typeListToArraySnapshot(table, snapshot) : table.toArray()
  ) as Y.XmlElement[];
  const stamped = rows.filter((row) =>
    Array.isArray(attribute(row, rowBasis, snapshot)),
  );
  if (!stamped.length) return;
  const original = identity(target.length);
  const grid = sourceGrid(
    rows,
    sourceBases(rows, original, snapshot),
    localCells,
    snapshot,
  );
  if (!grid) return;
  return placeRows(
    new Map(stamped.map((row) => [row, grid.get(row)])),
    original,
    snapshot,
  );
}

function computeLayout(
  table: Y.XmlElement,
  target: number[],
  localCells: Cells,
  snapshot?: Y.Snapshot,
): Layout {
  const rows = (
    snapshot ? Y.typeListToArraySnapshot(table, snapshot) : table.toArray()
  ) as Y.XmlElement[];
  const original = identity(target.length);
  const bases = sourceBases(rows, original, snapshot);
  const actualWidth = rows.length
    ? localCells(rows[0], snapshot).reduce(
        (width, cell) => width + cellSpan(cell, 'colspan', snapshot),
        0,
      )
    : 0;
  const tracked = bases.every((basis) => same(basis, target));
  const canonical = (): Layout => {
    const origins =
      stampedRowOrigins(table, localCells, snapshot) ?? new Map();
    return {
      columns: identity(actualWidth),
      rows: new Map(
        rows.map((row) => [row, localCells(row, snapshot, true, origins)]),
      ),
    };
  };
  if (actualWidth !== target.length) {
    const known =
      tracked &&
      rows.every(
        (row) =>
          Array.isArray(attribute(row, rowBasis, snapshot)) ||
          rowState(row, snapshot)?.cells.length ===
            (snapshot
              ? Y.typeListToArraySnapshot(row, snapshot).length
              : row.length),
      );
    return known ? { columns: target } : canonical();
  }
  if (tracked) return { columns: target };

  const grid = sourceGrid(rows, bases, localCells, snapshot);
  if (!grid) return canonical();
  // A disconnected merge may only be representable in its original column order.
  const candidates = [target, original, ...bases];
  const tried = new Set<string>();
  for (const columns of candidates) {
    const key = columns.join(',');
    if (tried.has(key)) continue;
    if (tried.size === maxSavedOrders) break;
    tried.add(key);
    const ordered = placeRows(grid, columns, snapshot);
    if (ordered) return { columns, rows: ordered };
  }
  return canonical();
}

export function tableLayout(
  table: Y.XmlElement,
  localCells: Cells,
  snapshot?: Y.Snapshot,
): Layout | undefined {
  const target = attribute(table, tableColumns, snapshot);
  if (!permutation(target)) return;
  const read = !snapshot && tableLayoutReadCache(table.doc);
  if (read) {
    const existing = read.get(table);
    if (existing) return existing;
    const layout = computeLayout(table, target, localCells);
    read.set(table, layout);
    return layout;
  }
  if (snapshot || table.doc._transaction?.changed.size)
    return computeLayout(table, target, localCells, snapshot);
  let cache = caches.get(table.doc);
  if (!cache) {
    cache = { tables: new WeakMap() };
    caches.set(table.doc, cache);
    table.doc.on('beforeObserverCalls', () => {
      cache.tables = new WeakMap();
    });
  }
  let layout = cache.tables.get(table);
  if (!layout) {
    layout = computeLayout(table, target, localCells);
    cache.tables.set(table, layout);
  }
  return layout;
}

export function saveTableColumns(
  table: LayoutElement,
  order: readonly number[],
  saveRow: (row: Y.XmlElement, columns: number[]) => void,
  before?: number[],
): void {
  if (!permutation(order))
    throw new RangeError('Expected a complete column permutation.');
  const stored = table.getAttribute(tableColumns);
  const previous =
    before?.length === order.length
      ? before
      : permutation(stored) && stored.length === order.length
        ? stored
        : identity(order.length);
  const next = order.map((column) => previous[column - 1]);
  table.doc.transact(() => {
    if (!permutation(stored) || !same(stored, next))
      table.setAttribute(tableColumns, next);
    for (const row of table.toArray() as Y.XmlElement[]) saveRow(row, next);
  });
}
