import type { TimelineZoom } from "@/ee/base/types/base.types";

export const TIMELINE_ZOOMS: readonly TimelineZoom[] = [
  "hours",
  "day",
  "week",
  "twoWeeks",
  "month",
  "quarter",
  "year",
  "fiveYears",
];

export const DEFAULT_TIMELINE_ZOOM: TimelineZoom = "month";

export type TimelineScale = {
  zoom: TimelineZoom;
  pxPerDay: number;
  halfRangeDays: number;
  tick: "quarterHour" | "hour" | "day" | "week" | "month";
  band: "day" | "month" | "year";
  snapMinutes: number;
  shadeWeekends: boolean;
};

export type TimelineTick = { day: number; label: string; isToday: boolean };
export type TimelineBand = { start: number; end: number; label: string };

export const TIMELINE_SCALES: Record<TimelineZoom, TimelineScale> = {
  hours: { zoom: "hours", pxPerDay: 288 * 24, halfRangeDays: 14, tick: "quarterHour", band: "day", snapMinutes: 15, shadeWeekends: false },
  day: { zoom: "day", pxPerDay: 52 * 24, halfRangeDays: 60, tick: "hour", band: "day", snapMinutes: 60, shadeWeekends: false },
  week: { zoom: "week", pxPerDay: 180, halfRangeDays: 365, tick: "day", band: "month", snapMinutes: 1440, shadeWeekends: true },
  twoWeeks: { zoom: "twoWeeks", pxPerDay: 80, halfRangeDays: 365, tick: "day", band: "month", snapMinutes: 1440, shadeWeekends: true },
  month: { zoom: "month", pxPerDay: 40, halfRangeDays: 730, tick: "day", band: "month", snapMinutes: 1440, shadeWeekends: true },
  quarter: { zoom: "quarter", pxPerDay: 12, halfRangeDays: 1460, tick: "week", band: "month", snapMinutes: 1440, shadeWeekends: false },
  year: { zoom: "year", pxPerDay: 5, halfRangeDays: 3650, tick: "week", band: "month", snapMinutes: 1440, shadeWeekends: false },
  fiveYears: { zoom: "fiveYears", pxPerDay: 1, halfRangeDays: 7300, tick: "month", band: "year", snapMinutes: 1440, shadeWeekends: false },
};

const MS_PER_DAY = 86_400_000;
const EPSILON = 1e-9;
const SECONDS_PER_DAY = 86_400;
const WALL = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/;

const pad = (n: number) => String(n).padStart(2, "0");

export function ymdToDay(ymd: string): number {
  return Date.parse(`${ymd}T00:00:00Z`) / MS_PER_DAY;
}

export function dayToYmd(day: number): string {
  return new Date(Math.floor(day) * MS_PER_DAY).toISOString().slice(0, 10);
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

export function snapDay(day: number, snapMinutes: number): number {
  const perDay = 1440 / snapMinutes;
  return Math.round(day * perDay) / perDay;
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function format(locale: string, options: Intl.DateTimeFormatOptions, day: number): string {
  const key = locale + JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" });
    formatters.set(key, formatter);
  }
  return formatter.format(new Date(Math.round(day * SECONDS_PER_DAY) * 1000));
}

export const weekdayOf = (day: number) => (((Math.floor(day) + 4) % 7) + 7) % 7;

const monthStart = (year: number, month: number) => Date.UTC(year, month, 1) / MS_PER_DAY;

function startOfMonthDay(day: number): number {
  const date = new Date(Math.floor(day) * MS_PER_DAY);
  return monthStart(date.getUTCFullYear(), date.getUTCMonth());
}

function nextMonthDay(day: number): number {
  const date = new Date(day * MS_PER_DAY);
  return monthStart(date.getUTCFullYear(), date.getUTCMonth() + 1);
}

function startOfYearDay(day: number): number {
  return monthStart(new Date(Math.floor(day) * MS_PER_DAY).getUTCFullYear(), 0);
}

function nextYearDay(day: number): number {
  return monthStart(new Date(day * MS_PER_DAY).getUTCFullYear() + 1, 0);
}

export function buildTicks(
  scale: TimelineScale,
  fromDay: number,
  toDay: number,
  opts: { weekStart: number; todayDay: number; locale: string; hour12: boolean },
): TimelineTick[] {
  const { weekStart, todayDay, locale, hour12 } = opts;
  const first = Math.floor(fromDay);
  const ticks: TimelineTick[] = [];

  if (scale.tick === "quarterHour" || scale.tick === "hour") {
    const perDay = scale.tick === "quarterHour" ? 96 : 24;
    const timeOptions: Intl.DateTimeFormatOptions =
      scale.tick === "quarterHour"
        ? { hour: "numeric", minute: "2-digit", hour12 }
        : { hour: "numeric", hour12 };
    for (let k = Math.floor(fromDay * perDay + EPSILON); k / perDay <= toDay; k++) {
      const day = k / perDay;
      ticks.push({ day, label: format(locale, timeOptions, day), isToday: false });
    }
    return ticks;
  }

  if (scale.tick === "day") {
    const withWeekday = scale.zoom === "week" || scale.zoom === "twoWeeks";
    for (let day = first; day <= toDay; day++) {
      const label = withWeekday
        ? `${format(locale, { weekday: "short" }, day)} ${format(locale, { day: "numeric" }, day)}`
        : format(locale, { day: "numeric" }, day);
      ticks.push({ day, label, isToday: day === todayDay });
    }
    return ticks;
  }

  if (scale.tick === "week") {
    for (let day = first + ((weekStart - weekdayOf(first) + 7) % 7); day <= toDay; day += 7) {
      ticks.push({ day, label: format(locale, { day: "numeric" }, day), isToday: false });
    }
    return ticks;
  }

  let day = startOfMonthDay(first);
  if (day < first) day = nextMonthDay(day);
  for (; day <= toDay; day = nextMonthDay(day)) {
    ticks.push({ day, label: format(locale, { month: "short" }, day), isToday: false });
  }
  return ticks;
}

export function buildBands(
  scale: TimelineScale,
  fromDay: number,
  toDay: number,
  locale: string,
): TimelineBand[] {
  const bands: TimelineBand[] = [];
  const first = Math.floor(fromDay);

  if (scale.band === "day") {
    for (let day = first; day <= toDay; day++) {
      bands.push({ start: day, end: day + 1, label: format(locale, DAY_PERIOD, day) });
    }
    return bands;
  }

  const isYear = scale.band === "year";
  let start = isYear ? startOfYearDay(first) : startOfMonthDay(first);
  while (start <= toDay) {
    const end = isYear ? nextYearDay(start) : nextMonthDay(start);
    const january = new Date(start * MS_PER_DAY).getUTCMonth() === 0;
    const monthOptions: Intl.DateTimeFormatOptions = january ? { month: "long", year: "numeric" } : { month: "long" };
    bands.push({ start, end, label: format(locale, isYear ? { year: "numeric" } : monthOptions, start) });
    start = end;
  }
  return bands;
}

const DAY_PERIOD: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", year: "numeric" };

export function formatPeriod(scale: TimelineScale, day: number, locale: string): string {
  if (scale.zoom === "hours" || scale.zoom === "day") return format(locale, DAY_PERIOD, day);
  if (scale.zoom === "year" || scale.zoom === "fiveYears") return format(locale, { year: "numeric" }, day);
  return format(locale, { month: "long", year: "numeric" }, day);
}
