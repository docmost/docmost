import {
  INVALID_DATE,
  instantToWall,
  legacyDateCell,
  normalizeDateCell,
  wallToInstant,
  type DateCell,
  type DateKind,
} from "../date";
import { dateKindOfProperty } from "../property";

export type TimelineRange = { startDay: number; endDay: number };

export type TimelineEdit = { mode: "move" | "start" | "end"; deltaDays: number };

export type TimelineRangeProperty = {
  id: string;
  type: string;
  typeOptions?: unknown;
};

export type TimelineRangeSource = {
  start: TimelineRangeProperty;
  end?: TimelineRangeProperty;
};

const MS_PER_DAY = 86_400_000;
const SECONDS_PER_DAY = 86_400;
const HOUR = 1 / 24;
const EPSILON = 1e-9;
const WALL = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;
const WALL_STRING = /^(\d{4}-\d{2}-\d{2}) (\d{2}):(\d{2})(?::(\d{2}))?$/;

const pad = (n: number) => String(n).padStart(2, "0");

export function ymdToDay(ymd: string): number {
  return Date.parse(`${ymd}T00:00:00Z`) / MS_PER_DAY;
}

export function dayToYmd(day: number): string {
  return new Date(Math.floor(day) * MS_PER_DAY).toISOString().slice(0, 10);
}

export function ceilDay(day: number): number {
  return Math.ceil(day - EPSILON);
}

export function wallToDay(wall: string): number {
  const match = WALL.exec(wall);
  if (!match) throw new RangeError("Invalid wall-clock time: " + wall);
  const seconds = Number(match[2]) * 3600 + Number(match[3]) * 60 + Number(match[4] ?? 0);
  return ymdToDay(match[1]) + seconds / SECONDS_PER_DAY;
}

export function dayToWall(day: number): string {
  const total = Math.round(day * SECONDS_PER_DAY);
  const whole = Math.floor(total / SECONDS_PER_DAY);
  const rest = total - whole * SECONDS_PER_DAY;
  const clock = `${pad(Math.floor(rest / 3600))}:${pad(Math.floor(rest / 60) % 60)}:${pad(rest % 60)}`;
  return `${dayToYmd(whole)} ${clock}`;
}

export function toWallString(instant: string, timeZone: string): string {
  const wall = instantToWall(instant, timeZone);
  return `${wall.ymd} ${pad(wall.hour)}:${pad(wall.minute)}:${pad(wall.second)}`;
}

export function fromWallString(value: string, timeZone: string): string {
  const match = WALL_STRING.exec(value);
  if (!match) throw new RangeError("Invalid wall-clock time: " + value);
  return wallToInstant(
    {
      ymd: match[1],
      hour: Number(match[2]),
      minute: Number(match[3]),
      second: match[4] === undefined ? 0 : Number(match[4]),
      millisecond: 0,
    },
    timeZone,
  );
}

export function readDateCell(value: unknown, kind: DateKind): DateCell | null {
  if (typeof value === "string") return legacyDateCell(value, kind);
  const cell = normalizeDateCell(value, kind);
  return cell === INVALID_DATE ? null : cell;
}

export function dateCellsEqual(a: DateCell | null, b: DateCell | null): boolean {
  if (!a || !b) return !a && !b;
  return a.start === b.start && (a.end ?? null) === (b.end ?? null);
}

function readCell(
  raw: unknown,
  property: TimelineRangeProperty,
): { cell: DateCell | null; kind: DateKind } | null {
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

export function readTimelineRangeFromValues(
  startValue: unknown,
  endValue: unknown,
  source: TimelineRangeSource,
  timeZone: string,
): TimelineRange | null {
  try {
    const startRead = readCell(startValue, source.start);
    if (!startRead?.cell) return null;
    const startDay = partToDay(startRead.cell.start, startRead.kind, timeZone);

    let endPart: string | undefined = startRead.cell.end;
    let endKind = startRead.kind;
    if (source.end) {
      const endRead = readCell(endValue, source.end);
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
  if (kind === "date") return dayToYmd(isEnd ? ceilDay(day) - 1 : day);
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

export function writeTimelineRangeToCells(
  range: TimelineRange,
  cells: Record<string, unknown>,
  source: TimelineRangeSource,
  timeZone: string,
): Record<string, unknown> | null {
  try {
    const startRead = readCell(cells[source.start.id], source.start);
    if (!startRead) return null;
    const { cell: current, kind } = startRead;
    const isDefaultLength = Math.abs(range.endDay - range.startDay - defaultLength(kind)) < EPSILON;
    const start = dayToPart(range.startDay, kind, timeZone, false);
    const next: Record<string, unknown> = {};

    if (!source.end) {
      const keepsEnd = kind === "date" || current?.end !== undefined || !isDefaultLength;
      const end = dayToPart(range.endDay, kind, timeZone, true);
      const nextCell = toNextCell(keepsEnd ? { start, end } : { start }, current, kind);
      return nextCell ? { [source.start.id]: nextCell } : null;
    }

    const startShift = current
      ? partToDay(start, kind, timeZone) - partToDay(current.start, kind, timeZone)
      : 0;
    const ownEnd = current?.end ? shiftPart(current.end, kind, startShift, timeZone) : undefined;
    const nextStart = toNextCell(ownEnd ? { start, end: ownEnd } : { start }, current, kind);
    if (nextStart) next[source.start.id] = nextStart;

    const endRead = readCell(cells[source.end.id], source.end);
    if (endRead && !(endRead.cell === null && isDefaultLength)) {
      const endStart = dayToPart(range.endDay, endRead.kind, timeZone, true);
      const old = endRead.cell;
      const endShift = old
        ? partToDay(endStart, endRead.kind, timeZone) - partToDay(old.start, endRead.kind, timeZone)
        : 0;
      const endOwn = old?.end ? shiftPart(old.end, endRead.kind, endShift, timeZone) : undefined;
      const nextEnd = toNextCell(endOwn ? { start: endStart, end: endOwn } : { start: endStart }, old, endRead.kind);
      if (nextEnd) next[source.end.id] = nextEnd;
    }
    return Object.keys(next).length > 0 ? next : null;
  } catch (err) {
    if (err instanceof RangeError) return null;
    throw err;
  }
}
