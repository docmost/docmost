import i18n from "@/i18n.ts";
import { IAnalyticsPeriod } from "@/ee/analytics/types/analytics.types";

export function browserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function formatCount(value: number): string {
  const locale = i18n.language || "en-US";
  if (Math.abs(value) >= 10_000) {
    return new Intl.NumberFormat(locale, {
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value);
  }
  return new Intl.NumberFormat(locale).format(value);
}

export function formatPercent(value: number, fractionDigits = 0): string {
  return new Intl.NumberFormat(i18n.language || "en-US", {
    style: "percent",
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

export function percentChange(
  current: number,
  previous: number | null | undefined,
): number | null {
  if (previous === null || previous === undefined) return null;
  if (previous === 0) return current === 0 ? 0 : null;
  return (current - previous) / previous;
}

export function ratio(part: number, whole: number): number {
  if (!whole) return 0;
  return Math.min(1, part / whole);
}

function bucketDate(bucket: string): Date {
  const [year, month, day] = bucket.split("-").map(Number);
  return new Date(year, month - 1, day);
}

export function formatBucket(
  bucket: string,
  interval: IAnalyticsPeriod["interval"],
  style: "axis" | "tooltip" = "axis",
): string {
  const date = bucketDate(bucket);
  const locale = i18n.language || "en-US";
  const label = new Intl.DateTimeFormat(locale, {
    month: "short",
    day: "numeric",
    ...(style === "tooltip" && { year: "numeric" }),
  }).format(date);
  if (interval === "week" && style === "tooltip") {
    return i18n.t("Week of {{date}}", { date: label });
  }
  return label;
}

export function formatDate(value: string | Date): string {
  return new Intl.DateTimeFormat(i18n.language || "en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(value));
}

export function formatWeekday(weekday: number, style: "short" | "long") {
  // 2024-01-01 was a monday, matching the server's 0 = monday
  return new Intl.DateTimeFormat(i18n.language || "en-US", {
    weekday: style,
  }).format(new Date(2024, 0, 1 + weekday));
}

export function formatHour(hour: number) {
  return new Intl.DateTimeFormat(i18n.language || "en-US", {
    hour: "numeric",
  }).format(new Date(2024, 0, 1, hour));
}

export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const rawStep = max / count;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const step =
    (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) *
    magnitude;
  const ticks: number[] = [];
  for (let value = 0; value <= max + step * 0.0001; value += step) {
    ticks.push(Math.round(value * 1000) / 1000);
  }
  if (ticks[ticks.length - 1] < max) {
    ticks.push(ticks[ticks.length - 1] + step);
  }
  return ticks;
}

export type CsvColumn<T> = {
  header: string;
  value: (row: T) => string | number | null | undefined;
};

export function toCsv<T>(rows: T[], columns: CsvColumn<T>[]): string {
  const escape = (value: string | number | null | undefined) => {
    const text = value === null || value === undefined ? "" : String(value);
    const guarded = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
    return /[",\n\r]/.test(guarded) ? `"${guarded.replace(/"/g, '""')}"` : guarded;
  };
  const lines = [
    columns.map((column) => escape(column.header)).join(","),
    ...rows.map((row) =>
      columns.map((column) => escape(column.value(row))).join(","),
    ),
  ];
  return lines.join("\r\n");
}

export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function csvFilename(name: string, period: IAnalyticsPeriod): string {
  const day = (value: string) => value.slice(0, 10);
  if (period.days === "all") return `${name}-all-time-${day(period.to)}.csv`;
  return `${name}-${day(period.from)}-to-${day(period.to)}.csv`;
}
