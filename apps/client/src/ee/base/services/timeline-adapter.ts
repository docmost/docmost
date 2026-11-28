import {
  INVALID_DATE,
  dateKindOfProperty,
  normalizeDateCell,
  type DateCell,
  type DateKind,
} from "@docmost/base-formula/client";
import type {
  IBaseProperty,
  IBaseRow,
  TimelineViewConfig,
} from "@/ee/base/types/base.types";
import {
  isPropertyConverting,
  systemAccessorFor,
} from "@/ee/base/property-types/property-type.registry";
import { isCalendarDateSourceType } from "@/ee/base/services/calendar-adapter";
import { dateCellsEqual, readDateCell } from "@/ee/base/utils/date-cell";
import { fromWallString, toWallString } from "@/ee/base/utils/wall-clock";
import {
  dayToWall,
  dayToYmd,
  wallToDay,
  ymdToDay,
  type TimelineScale,
} from "./timeline-scale";

export type TimelineDateSource = { start: IBaseProperty; end?: IBaseProperty };

export type TimelineRange = { startDay: number; endDay: number };

export type TimelineEdit = { mode: "move" | "start" | "end"; deltaDays: number };

const MINUTES_PER_DAY = 1440;
const HOUR = 1 / 24;
const EPSILON = 1e-9;

function rawValue(row: IBaseRow, property: IBaseProperty): unknown {
  const accessor = property.type === "date" ? null : systemAccessorFor(property.type);
  return accessor ? accessor(row) : row.cells[property.id];
}

function readCell(raw: unknown, property: IBaseProperty): { cell: DateCell | null; kind: DateKind } | null {
  const kind = dateKindOfProperty(property.type, property.typeOptions);
  if (!kind) return null;
  let cell = readDateCell(raw, kind);
  if (!cell && raw && typeof raw === "object") cell = readDateCell({ start: (raw as DateCell).start }, kind);
  return { cell, kind };
}

function partToDay(part: string, kind: DateKind, timeZone: string): number {
  return kind === "date" ? ymdToDay(part) : wallToDay(toWallString(part, timeZone));
}

function defaultLength(kind: DateKind): number {
  return kind === "date" ? 1 : HOUR;
}

export function resolveTimelineSource(
  properties: IBaseProperty[],
  config?: TimelineViewConfig,
): TimelineDateSource | null {
  const start = properties.find((p) => p.id === config?.datePropertyId);
  if (!start || !isCalendarDateSourceType(start.type)) return null;
  const end = properties.find((p) => p.id === config?.endPropertyId);
  if (!end || end.id === start.id || end.type !== "date") return { start };
  return { start, end };
}

export function readTimelineRange(
  row: IBaseRow,
  source: TimelineDateSource,
  timeZone: string,
): TimelineRange | null {
  try {
    const startRead = readCell(rawValue(row, source.start), source.start);
    if (!startRead?.cell) return null;
    const startDay = partToDay(startRead.cell.start, startRead.kind, timeZone);

    let endPart: string | undefined = startRead.cell.end;
    let endKind = startRead.kind;
    if (source.end) {
      const endRead = readCell(rawValue(row, source.end), source.end);
      endPart = endRead?.cell?.start;
      endKind = endRead?.kind ?? endKind;
    }

    let endDay = startDay + defaultLength(startRead.kind);
    if (endPart) {
      const explicit = partToDay(endPart, endKind, timeZone) + (endKind === "date" ? 1 : 0);
      if (explicit > startDay) endDay = explicit;
    }
    return { startDay, endDay };
  } catch (err) {
    if (err instanceof RangeError) return null;
    throw err;
  }
}

export function timelineRowTitle(row: IBaseRow, titleProperty: IBaseProperty | undefined): string | null {
  const value = titleProperty ? row.cells[titleProperty.id] : undefined;
  return typeof value === "string" && value ? value : null;
}

export function isTimelineSourceEditable(source: TimelineDateSource): boolean {
  return [source.start, source.end].every(
    (p) => !p || (p.type === "date" && !isPropertyConverting(p)),
  );
}

export function applyTimelineEdit(
  range: TimelineRange,
  edit: TimelineEdit,
  minDays: number,
): TimelineRange {
  const { startDay, endDay } = range;
  const { mode, deltaDays } = edit;
  if (mode === "move") return { startDay: startDay + deltaDays, endDay: endDay + deltaDays };
  if (mode === "start") {
    return { startDay: Math.min(startDay + deltaDays, Math.max(startDay, endDay - minDays)), endDay };
  }
  return { startDay, endDay: Math.max(endDay + deltaDays, Math.min(endDay, startDay + minDays)) };
}

function dayToPart(day: number, kind: DateKind, timeZone: string, isEnd: boolean): string {
  if (kind === "date") return dayToYmd(isEnd ? Math.ceil(day - EPSILON) - 1 : day);
  return fromWallString(dayToWall(day), timeZone);
}

function shiftPart(part: string, kind: DateKind, days: number, timeZone: string): string {
  if (kind === "date") return dayToYmd(ymdToDay(part) + days);
  return fromWallString(dayToWall(wallToDay(toWallString(part, timeZone)) + days), timeZone);
}

function toNextCell(next: DateCell, current: DateCell | null, kind: DateKind): DateCell | null {
  const cell = normalizeDateCell(next, kind);
  if (cell === INVALID_DATE || !cell) throw new RangeError("Invalid timeline cell");
  return dateCellsEqual(cell, current) ? null : cell;
}

export function rangeToCells(
  range: TimelineRange,
  row: Pick<IBaseRow, "cells">,
  source: TimelineDateSource,
  timeZone: string,
): Record<string, unknown> | null {
  if (!isTimelineSourceEditable(source)) return null;
  try {
    const startRead = readCell(row.cells[source.start.id], source.start);
    if (!startRead) return null;
    const { cell: current, kind } = startRead;
    const isDefaultLength = Math.abs(range.endDay - range.startDay - defaultLength(kind)) < EPSILON;
    const start = dayToPart(range.startDay, kind, timeZone, false);
    const cells: Record<string, unknown> = {};

    if (!source.end) {
      const keepsEnd = kind === "date" || current?.end !== undefined || !isDefaultLength;
      const end = dayToPart(range.endDay, kind, timeZone, true);
      const next = toNextCell(keepsEnd ? { start, end } : { start }, current, kind);
      return next ? { [source.start.id]: next } : null;
    }

    const startShift = current
      ? partToDay(start, kind, timeZone) - partToDay(current.start, kind, timeZone)
      : 0;
    const ownEnd = current?.end ? shiftPart(current.end, kind, startShift, timeZone) : undefined;
    const nextStart = toNextCell(ownEnd ? { start, end: ownEnd } : { start }, current, kind);
    if (nextStart) cells[source.start.id] = nextStart;

    const endRead = readCell(row.cells[source.end.id], source.end);
    if (endRead && !(endRead.cell === null && isDefaultLength)) {
      const endStart = dayToPart(range.endDay, endRead.kind, timeZone, true);
      const old = endRead.cell;
      const endShift = old
        ? partToDay(endStart, endRead.kind, timeZone) - partToDay(old.start, endRead.kind, timeZone)
        : 0;
      const endOwn = old?.end ? shiftPart(old.end, endRead.kind, endShift, timeZone) : undefined;
      const nextEnd = toNextCell(endOwn ? { start: endStart, end: endOwn } : { start: endStart }, old, endRead.kind);
      if (nextEnd) cells[source.end.id] = nextEnd;
    }
    return Object.keys(cells).length > 0 ? cells : null;
  } catch (err) {
    if (err instanceof RangeError) return null;
    throw err;
  }
}

export function snapForSource(source: TimelineDateSource, scale: TimelineScale): number {
  const dateOnly = [source.start, source.end].some(
    (p) => p && dateKindOfProperty(p.type, p.typeOptions) === "date",
  );
  return dateOnly ? MINUTES_PER_DAY : scale.snapMinutes;
}

export function placeholderRange(
  day: number,
  source: TimelineDateSource,
  scale: TimelineScale,
): TimelineRange {
  const snap = snapForSource(source, scale);
  if (snap >= MINUTES_PER_DAY) return { startDay: Math.floor(day), endDay: Math.floor(day) + 1 };
  const perDay = MINUTES_PER_DAY / snap;
  const startDay = Math.floor(day * perDay + EPSILON) / perDay;
  return { startDay, endDay: startDay + 1 / perDay };
}

export function dragCreateRange(
  fromDay: number,
  toDay: number,
  source: TimelineDateSource,
  scale: TimelineScale,
): TimelineRange {
  const first = Math.min(fromDay, toDay);
  const last = Math.max(fromDay, toDay);
  const snap = snapForSource(source, scale);
  if (snap >= MINUTES_PER_DAY) return { startDay: Math.floor(first), endDay: Math.floor(last) + 1 };
  const perDay = MINUTES_PER_DAY / snap;
  const startDay = Math.floor(first * perDay + EPSILON) / perDay;
  const endDay = Math.max(Math.ceil(last * perDay - EPSILON) / perDay, startDay + 1 / perDay);
  return { startDay, endDay };
}

export function offscreenSide(
  range: TimelineRange | null,
  viewStartDay: number,
  viewEndDay: number,
): "left" | "right" | null {
  if (!range) return null;
  if (range.endDay <= viewStartDay) return "left";
  if (range.startDay >= viewEndDay) return "right";
  return null;
}
