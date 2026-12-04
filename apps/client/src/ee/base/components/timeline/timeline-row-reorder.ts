import type { IBaseRow } from "@/ee/base/types/base.types";
import { TIMELINE_AXIS_HEIGHT, TIMELINE_ROW_HEIGHT } from "./timeline.constants";
import classes from "@/ee/base/styles/timeline.module.css";

type RowDrop = { targetRowId: string; position: "above" | "below" };

export type ReorderTimelineRow = (
  rowId: string,
  targetRowId: string,
  position: RowDrop["position"],
) => void;

function dropAtRow(y: number, rowId: string, rows: IBaseRow[], hasNextPage: boolean) {
  if (!rows.length) return null;
  const index = Math.max(0, Math.min(Math.floor(y / TIMELINE_ROW_HEIGHT), rows.length - 1));
  const below = y >= (index + 0.5) * TIMELINE_ROW_HEIGHT;
  const slot = below ? index + 1 : index;
  if (rows[slot]?.id === rowId || rows[slot - 1]?.id === rowId) return null;
  // The next page supplies the other neighbor for an insertion at the loaded boundary.
  if (slot === rows.length && hasNextPage) return null;
  return { targetRowId: rows[index].id, position: below ? "below" : "above", slot } as const;
}

export function startTimelineRowReorder(
  rowId: string,
  bar: HTMLElement,
  scroller: HTMLElement,
  overlay: HTMLElement,
  tableWidth: number,
  startY: number,
) {
  const bounds = bar.getBoundingClientRect();
  const viewportLeft = scroller.getBoundingClientRect().left + scroller.clientLeft;
  const left = Math.max(bounds.left, viewportLeft + tableWidth);
  const right = Math.min(bounds.right, viewportLeft + scroller.clientWidth);
  const grabOffset = startY - bounds.top;
  const ghost = document.createElement("div");
  ghost.className = `${classes.bar} ${classes.rowDragPreview}`;
  ghost.style.left = `${left - overlay.getBoundingClientRect().left}px`;
  ghost.style.width = `${Math.max(0, right - left)}px`;
  const label = bar.querySelector(`.${classes.barLabelLayer}`);
  if (label) ghost.append(label.cloneNode(true));
  const line = document.createElement("div");
  line.className = classes.rowDropLine;
  line.dataset.timelineRowDrop = "";
  line.hidden = true;
  overlay.append(ghost, line);
  bar.dataset.reordering = "true";

  function update(clientX: number, clientY: number, rows: IBaseRow[], hasNextPage: boolean): RowDrop | null {
    const rect = scroller.getBoundingClientRect();
    const left = rect.left + scroller.clientLeft;
    const top = rect.top + scroller.clientTop;
    const y = clientY - top - TIMELINE_AXIS_HEIGHT + scroller.scrollTop;
    ghost.style.transform = `translateY(${y - grabOffset}px)`;
    const inside = clientX >= left && clientX < left + scroller.clientWidth &&
      clientY >= top + TIMELINE_AXIS_HEIGHT && clientY < top + scroller.clientHeight;
    const drop = inside ? dropAtRow(y, rowId, rows, hasNextPage) : null;
    line.hidden = !drop;
    if (drop) line.style.top = `${drop.slot * TIMELINE_ROW_HEIGHT}px`;
    return drop;
  }

  return {
    update,
    remove() {
      ghost.remove();
      line.remove();
      delete bar.dataset.reordering;
    },
  };
}
