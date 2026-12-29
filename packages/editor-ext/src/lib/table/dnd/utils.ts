import {
  cellAround,
  CellSelection,
  inSameTable,
  pointsAtCell,
  TableMap,
} from "@tiptap/pm/tables"
import { Node as ProseMirrorNode, ResolvedPos } from "@tiptap/pm/model"
import { Transaction } from "@tiptap/pm/state"
import { EditorView } from "@tiptap/pm/view"
import { ySyncPluginKey } from "@tiptap/y-tiptap"
import { findTable } from "../utils/query"
import type { TableHandleState } from "./dnd-extension"

export function getHoveringCell(
  view: EditorView,
  event: MouseEvent,
): HoveringCellInfo | undefined {
  const domCell = domCellAround(event.target as HTMLElement | null)
  if (!domCell) return

  // Resolve directly from the cell DOM rather than via coords. The previous
  // center-coords approach broke on tall merged cells — their visual center
  // can land in empty space whose closest PM position resolves to an
  // adjacent cell. `posAtDOM(td, 0)` is always inside this cell, regardless
  // of rowspan/colspan.
  let pos: number
  try {
    pos = view.posAtDOM(domCell, 0)
  } catch {
    return
  }
  const $cellPos = cellAround(view.state.doc.resolve(pos))
  if (!$cellPos) return

  return cellInfoFromResolvedCell($cellPos)
}

/**
 * Build HoveringCellInfo from a resolved position whose parent is a
 * table cell (i.e. the result of `cellAround` on some inner position).
 */
export function cellInfoFromResolvedCell(
  $cellPos: ResolvedPos,
): HoveringCellInfo {
  const map = TableMap.get($cellPos.node(-1))
  const tableStart = $cellPos.start(-1)
  const cellRect = map.findCell($cellPos.pos - tableStart)
  const rowIndex = cellRect.top
  const colIndex = cellRect.left

  return {
    rowIndex,
    colIndex,
    cellPos: $cellPos.pos,
    rowFirstCellPos: getCellPos(map, tableStart, rowIndex, 0),
    colFirstCellPos: getCellPos(map, tableStart, 0, colIndex),
  }
}

export function handlesAtCell(
  $cell: ResolvedPos | null,
): Pick<TableHandleState, "hoveringCell" | "tableNode" | "tablePos"> {
  const table = $cell && findTable($cell)
  return {
    hoveringCell: $cell && cellInfoFromResolvedCell($cell),
    tableNode: table?.node ?? null,
    tablePos: table?.pos ?? null,
  }
}

// The user's own undo and redo also have a change origin.
export function isRemoteChange(tr: Transaction): boolean {
  const sync = tr.getMeta(ySyncPluginKey)
  return !!sync?.isChangeOrigin && !sync.isUndoRedoOperation
}

export function followHandles(
  tr: Transaction,
  prev: TableHandleState,
): Partial<TableHandleState> | null {
  if (!tr.docChanged || !prev.hoveringCell || prev.dragging) return null

  const $cell = followCell(tr, prev.hoveringCell.cellPos)
  if (!$cell || !isInTableMap($cell)) {
    return { ...handlesAtCell(null), frozen: false }
  }

  const moved = $cell.pos !== prev.hoveringCell.cellPos
  return moved || $cell.node(-1) !== prev.tableNode ? handlesAtCell($cell) : null
}

// Overlapping cells can be missing until prosemirror-tables repairs them.
function isInTableMap($cell: ResolvedPos): boolean {
  const { map } = TableMap.get($cell.node(-1))
  return map.includes($cell.pos - $cell.start(-1))
}

// Undo and remote edits replace whole blocks, so cells are found again by node.
function followCell(tr: Transaction, cellPos: number): ResolvedPos | null {
  const $mapped = tr.doc.resolve(tr.mapping.map(cellPos))
  if (pointsAtCell($mapped)) return $mapped

  const $before = tr.before.resolve(cellPos)
  const from = $before.before(1)
  const to = $before.after(1)
  const before = cellsBetween(tr.before, from, to)
  const after = cellsBetween(
    tr.doc,
    tr.mapping.map(from, -1),
    tr.mapping.map(to),
  )

  // The rows of a new table share their cell nodes.
  const isSameNode = (cell: { node: ProseMirrorNode }) =>
    cell.node === $before.nodeAfter
  const reused =
    before.filter(isSameNode).length === 1 ? after.find(isSameNode) : undefined
  const samePlace =
    before.length === after.length
      ? after[before.findIndex((cell) => cell.pos === cellPos)]
      : undefined
  const cell = reused ?? samePlace
  return cell ? tr.doc.resolve(cell.pos) : null
}

export function followCellSelection(
  trs: readonly Transaction[],
  selection: CellSelection,
): CellSelection | null {
  const follow = ($cell: ResolvedPos) =>
    trs.reduce<ResolvedPos | null>(
      ($pos, tr) => ($pos && tr.docChanged ? followCell(tr, $pos.pos) : $pos),
      $cell,
    )
  const $anchor = follow(selection.$anchorCell)
  const $head = follow(selection.$headCell)
  if (!$anchor || !$head || !inSameTable($anchor, $head)) return null

  // prosemirror-tables repairs an uneven table next, which shifts its cells.
  if (TableMap.get($anchor.node(-1)).problems?.length) return null

  const followed = new CellSelection($anchor, $head)
  return isSameShape(selection, followed) ? followed : null
}

// A selected column may get taller and a selected row wider, nothing else.
function isSameShape(prev: CellSelection, next: CellSelection): boolean {
  const [a, b] = [prev, next].map(({ $anchorCell, $headCell }) => {
    const start = $anchorCell.start(-1)
    const { left, right, top, bottom } = TableMap.get(
      $anchorCell.node(-1),
    ).rectBetween($anchorCell.pos - start, $headCell.pos - start)
    return { rows: bottom - top, columns: right - left }
  })
  const isRow = prev.isRowSelection()
  const isColumn = prev.isColSelection()
  return (
    (a.columns === b.columns || (isRow && !isColumn)) &&
    (a.rows === b.rows || (isColumn && !isRow))
  )
}

function cellsBetween(doc: ProseMirrorNode, from: number, to: number) {
  const cells: { node: ProseMirrorNode; pos: number }[] = []
  doc.nodesBetween(from, to, (node, pos, parent) => {
    if (parent?.type.spec.tableRole === "row") cells.push({ node, pos })
    return !node.isTextblock
  })
  return cells
}

function domCellAround(target: HTMLElement | null): HTMLElement | null {
  while (target && target.nodeName != 'TD' && target.nodeName != 'TH') {
    target = target.classList?.contains('ProseMirror')
      ? null
      : (target.parentNode as HTMLElement | null)
  }
  return target
}

export interface HoveringCellInfo {
  rowIndex: number
  colIndex: number
  cellPos: number
  rowFirstCellPos: number
  colFirstCellPos: number
}

function getCellPos(
  map: TableMap,
  tableStart: number,
  rowIndex: number,
  colIndex: number,
) {
  const cellIndex = getCellIndex(map, rowIndex, colIndex)
  const posInTable = map.map[cellIndex]
  return tableStart + posInTable
}

function getCellIndex(
  map: TableMap,
  rowIndex: number,
  colIndex: number,
): number {
  return map.width * rowIndex + colIndex
}

function getTableDOMByPos(view: EditorView, pos: number): HTMLTableElement | undefined {
  const dom = view.domAtPos(pos).node
  if (!dom) return
  const element = dom instanceof HTMLElement ? dom : dom.parentElement
  const table = element?.closest('table')
  return table ?? undefined
}

function getTargetFirstCellDOM(table: HTMLTableElement, index: number, direction: 'row' | 'col'): HTMLTableCellElement | undefined {
  if (direction === 'row') {
    const row = table.querySelectorAll('tr')[index]
    const cell = row?.querySelector<HTMLTableCellElement>('th,td')
    return cell ?? undefined
  } else {
    const row = table.querySelector('tr')
    const cell = row?.querySelectorAll<HTMLTableCellElement>('th,td')[index]
    return cell ?? undefined
  }
}

export type DraggingDOMs = {
    table: HTMLTableElement
    cell: HTMLTableCellElement
}

export function getDndRelatedDOMs(view: EditorView, cellPos: number | undefined, draggingIndex: number, direction: 'row' | 'col'): DraggingDOMs | undefined {
  if (cellPos == null) return
  const table = getTableDOMByPos(view, cellPos)
  if (!table) return
  const cell = getTargetFirstCellDOM(table, draggingIndex, direction)
  if (!cell) return
  return { table, cell }
}