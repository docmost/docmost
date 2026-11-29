import {
  applyTimelineEdit,
  dateKindOfProperty,
  readTimelineRangeFromValues,
  writeTimelineRangeToCells,
  type TimelineEdit,
  type TimelineRange,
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
import type { TimelineScale } from "./timeline-scale";

export type TimelineDateSource = { start: IBaseProperty; end?: IBaseProperty };

export type { TimelineRange, TimelineEdit };
export { applyTimelineEdit };

const MINUTES_PER_DAY = 1440;
const EPSILON = 1e-9;

function rawValue(row: IBaseRow, property: IBaseProperty): unknown {
  const accessor = property.type === "date" ? null : systemAccessorFor(property.type);
  return accessor ? accessor(row) : row.cells[property.id];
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
  return readTimelineRangeFromValues(
    rawValue(row, source.start),
    source.end ? rawValue(row, source.end) : undefined,
    source,
    timeZone,
  );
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

export function rangeToCells(
  range: TimelineRange,
  row: Pick<IBaseRow, "cells">,
  source: TimelineDateSource,
  timeZone: string,
): Record<string, unknown> | null {
  if (!isTimelineSourceEditable(source)) return null;
  return writeTimelineRangeToCells(range, row.cells, source, timeZone);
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
