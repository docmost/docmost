import { KeyboardEvent, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Group, Text } from "@mantine/core";
import classes from "@/ee/analytics/styles/analytics.module.css";
import { IHeatmapCell } from "@/ee/analytics/types/analytics.types";
import {
  formatCount,
  formatHour,
  formatWeekday,
} from "@/ee/analytics/lib/analytics-format";

const SHADES = [12, 30, 50, 72, 100];
const HOUR_LABELS = [0, 6, 12, 18];

type ActivityHeatmapProps = {
  cells: IHeatmapCell[];
};

function shadeFor(value: number, max: number) {
  if (value <= 0 || max <= 0) return undefined;
  const step = Math.min(
    SHADES.length - 1,
    Math.floor((value / max) * SHADES.length),
  );
  return `color-mix(in srgb, var(--analytics-series-1) ${SHADES[step]}%, var(--analytics-empty))`;
}

export function ActivityHeatmap({ cells }: ActivityHeatmapProps) {
  const { t } = useTranslation();
  const gridRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<{
    weekday: number;
    hour: number;
  } | null>(null);

  const moveFocus = (
    event: KeyboardEvent<HTMLSpanElement>,
    weekday: number,
    hour: number,
  ) => {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
    };
    const move = moves[event.key];
    if (!move) return;
    event.preventDefault();
    const nextDay = Math.min(6, Math.max(0, weekday + move[0]));
    const nextHour = Math.min(23, Math.max(0, hour + move[1]));
    gridRef.current
      ?.querySelector<HTMLSpanElement>(`[data-cell="${nextDay}-${nextHour}"]`)
      ?.focus();
  };

  const { grid, max } = useMemo(() => {
    const values = Array.from({ length: 7 }, () => new Array(24).fill(0));
    let peak = 0;
    for (const cell of cells) {
      values[cell.weekday][cell.hour] = cell.views;
      peak = Math.max(peak, cell.views);
    }
    return { grid: values, max: peak };
  }, [cells]);

  const describe = (weekday: number, hour: number) =>
    t("{{day}} {{hour}}: {{count}} views", {
      day: formatWeekday(weekday, "long"),
      hour: formatHour(hour),
      count: grid[weekday][hour],
    });

  return (
    <div>
      <div
        ref={gridRef}
        className={classes.heatmap}
        role="grid"
        aria-label={t("Views by day and hour")}
      >
        <div className={classes.heatmapRow} aria-hidden>
          <span />
          {Array.from({ length: 24 }, (_, hour) => (
            <span key={hour} className={classes.heatmapHour}>
              {HOUR_LABELS.includes(hour) ? formatHour(hour) : ""}
            </span>
          ))}
        </div>
        {grid.map((row, weekday) => (
          <div key={weekday} role="row" className={classes.heatmapRow}>
            <span role="rowheader" className={classes.heatmapDay}>
              {formatWeekday(weekday, "short")}
            </span>
            {row.map((value, hour) => (
              <span
                key={hour}
                role="gridcell"
                data-cell={`${weekday}-${hour}`}
                tabIndex={weekday === 0 && hour === 0 ? 0 : -1}
                onKeyDown={(event) => moveFocus(event, weekday, hour)}
                aria-label={describe(weekday, hour)}
                className={classes.heatmapCell}
                style={{ background: shadeFor(value, max) }}
                onPointerEnter={() => setHovered({ weekday, hour })}
                onPointerLeave={() => setHovered(null)}
                onFocus={() => setHovered({ weekday, hour })}
                onBlur={() => setHovered(null)}
              />
            ))}
          </div>
        ))}
      </div>

      <Group justify="space-between" mt="sm" gap="xs" wrap="nowrap">
        <Text size="xs" c="dimmed" aria-live="polite" truncate>
          {hovered
            ? describe(hovered.weekday, hovered.hour)
            : t("Peak: {{value}} views in one hour", { value: formatCount(max) })}
        </Text>
        <div className={classes.heatmapScale} aria-hidden>
          <span>{t("Less")}</span>
          <span
            className={classes.heatmapSwatch}
            style={{ background: "var(--analytics-empty)" }}
          />
          {SHADES.map((shade) => (
            <span
              key={shade}
              className={classes.heatmapSwatch}
              style={{
                background: `color-mix(in srgb, var(--analytics-series-1) ${shade}%, var(--analytics-empty))`,
              }}
            />
          ))}
          <span>{t("More")}</span>
        </div>
      </Group>
    </div>
  );
}
