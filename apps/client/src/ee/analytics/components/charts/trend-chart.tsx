import { KeyboardEvent, PointerEvent, useId, useMemo, useState } from "react";
import { useElementSize } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import { IconChartTrendingUp } from "@/components/icons/icon-chart-trending-up";
import classes from "@/ee/analytics/styles/analytics.module.css";
import { EmptyState } from "@/components/ui/empty-state";
import {
  formatBucket,
  formatCount,
  niceTicks,
} from "@/ee/analytics/lib/analytics-format";
import {
  areaPath,
  ChartPoint,
  monotonePath,
  roundedTopBar,
} from "@/ee/analytics/lib/chart-geometry";

export type TrendSeries = {
  key: string;
  label: string;
  color: string;
  values: number[];
  kind: "area" | "line" | "bar" | "comparison";
  buckets?: string[];
};

type TrendChartProps = {
  buckets: string[];
  interval: "day" | "week";
  series: TrendSeries[];
  ariaLabel: string;
  height?: number;
  formatValue?: (value: number) => string;
};

const PADDING = { top: 10, right: 8, bottom: 26 };
const AXIS_GAP = 10;

export function TrendChart({
  buckets,
  interval,
  series,
  ariaLabel,
  height = 220,
  formatValue = formatCount,
}: TrendChartProps) {
  const { t } = useTranslation();
  const gradientId = useId();
  const { ref, width } = useElementSize();
  const [active, setActive] = useState<number | null>(null);

  const count = buckets.length;
  const isBar = series.some((s) => s.kind === "bar");
  const max = Math.max(0, ...series.flatMap((s) => s.values));
  const ticks = useMemo(() => niceTicks(max), [max]);
  const top = ticks[ticks.length - 1] || 1;
  const isEmpty = max === 0;

  const axisWidth =
    Math.max(...ticks.map((tick) => formatValue(tick).length)) * 6.6 + AXIS_GAP;
  const plotLeft = Math.ceil(axisWidth);
  const plotWidth = Math.max(0, width - plotLeft - PADDING.right);
  const plotHeight = height - PADDING.top - PADDING.bottom;
  const baseline = PADDING.top + plotHeight;
  const band = count > 0 ? plotWidth / count : 0;

  const xAt = (index: number) =>
    isBar
      ? plotLeft + band * (index + 0.5)
      : plotLeft + (count <= 1 ? plotWidth / 2 : (plotWidth * index) / (count - 1));
  const yAt = (value: number) => baseline - (value / top) * plotHeight;

  const labelIndexes = useMemo(() => {
    if (count === 0 || plotWidth === 0) return [];
    const capacity = Math.max(2, Math.floor(plotWidth / 72));
    const step = Math.max(1, Math.ceil(count / capacity));
    const indexes: number[] = [];
    for (let i = 0; i < count; i += step) indexes.push(i);
    return indexes;
  }, [count, plotWidth]);

  const indexFromPointer = (clientX: number, target: SVGSVGElement) => {
    const x = clientX - target.getBoundingClientRect().left;
    if (count === 0) return null;
    const raw = isBar
      ? Math.floor((x - plotLeft) / band)
      : Math.round(((x - plotLeft) / Math.max(plotWidth, 1)) * (count - 1));
    return Math.min(count - 1, Math.max(0, raw));
  };

  const handlePointerMove = (event: PointerEvent<SVGSVGElement>) => {
    setActive(indexFromPointer(event.clientX, event.currentTarget));
  };

  const handleKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    if (count === 0) return;
    const current = active ?? count - 1;
    const next =
      event.key === "ArrowLeft"
        ? Math.max(0, current - 1)
        : event.key === "ArrowRight"
          ? Math.min(count - 1, current + 1)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? count - 1
              : null;
    if (event.key === "Escape") {
      setActive(null);
      return;
    }
    if (next === null) return;
    event.preventDefault();
    setActive(next);
  };

  const pointsOf = (values: number[]): ChartPoint[] =>
    values.slice(0, count).map((value, index) => [xAt(index), yAt(value)]);

  const valueSeries = series.filter((s) => s.kind !== "comparison");
  const tooltipLeft = active !== null ? xAt(active) : 0;
  const flip = tooltipLeft > width / 2;

  return (
    <div ref={ref} className={classes.chartFrame} style={{ height }}>
      {isEmpty ? (
        <div className={classes.chartEmpty}>
          <EmptyState
            compact
            icon={IconChartTrendingUp}
            title={t("No activity")}
          />
        </div>
      ) : width > 0 && (
        <svg
          className={classes.chartSvg}
          width={width}
          height={height}
          role="img"
          aria-label={ariaLabel}
          tabIndex={0}
          onPointerMove={handlePointerMove}
          onPointerLeave={() => setActive(null)}
          onFocus={() => setActive(count > 0 ? count - 1 : null)}
          onBlur={() => setActive(null)}
          onKeyDown={handleKeyDown}
        >
          <defs>
            {series
              .filter((s) => s.kind === "area")
              .map((s) => (
                <linearGradient
                  key={s.key}
                  id={`${gradientId}-${s.key}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor={s.color} stopOpacity={0.18} />
                  <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
                </linearGradient>
              ))}
          </defs>

          {ticks.map((tick) => (
            <g key={tick}>
              <line
                className={classes.gridLine}
                x1={plotLeft}
                x2={plotLeft + plotWidth}
                y1={yAt(tick)}
                y2={yAt(tick)}
              />
              <text
                className={classes.axisText}
                x={plotLeft - AXIS_GAP}
                y={yAt(tick)}
                textAnchor="end"
                dominantBaseline="middle"
              >
                {formatValue(tick)}
              </text>
            </g>
          ))}

          {labelIndexes.map((index) => {
            const x = xAt(index);
            const anchor =
              !isBar && index === 0
                ? "start"
                : !isBar && index === count - 1
                  ? "end"
                  : "middle";
            return (
              <text
                key={buckets[index]}
                className={classes.axisText}
                x={x}
                y={height - 6}
                textAnchor={anchor}
              >
                {formatBucket(buckets[index], interval)}
              </text>
            );
          })}

          {series
            .filter((s) => s.kind === "comparison")
            .map((s) => (
              <path
                key={s.key}
                d={monotonePath(pointsOf(s.values))}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

          {series
            .filter((s) => s.kind === "bar")
            .map((s) =>
              s.values.slice(0, count).map((value, index) => {
                const barWidth = Math.max(2, Math.min(24, band * 0.62));
                return (
                  <path
                    key={`${s.key}-${index}`}
                    d={roundedTopBar(
                      xAt(index) - barWidth / 2,
                      yAt(value),
                      barWidth,
                      baseline,
                    )}
                    fill={s.color}
                    opacity={active === null || active === index ? 1 : 0.55}
                  />
                );
              }),
            )}

          {series
            .filter((s) => s.kind === "area")
            .map((s) => (
              <path
                key={`${s.key}-area`}
                d={areaPath(pointsOf(s.values), baseline)}
                fill={`url(#${gradientId}-${s.key})`}
              />
            ))}

          {series
            .filter((s) => s.kind === "area" || s.kind === "line")
            .map((s) => (
              <path
                key={`${s.key}-line`}
                d={monotonePath(pointsOf(s.values))}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}

          {active !== null && (
            <g>
              {!isBar && (
                <line
                  className={classes.crosshair}
                  x1={xAt(active)}
                  x2={xAt(active)}
                  y1={PADDING.top}
                  y2={baseline}
                />
              )}
              {series
                .filter((s) => s.kind !== "bar")
                .map((s) => (
                  <circle
                    key={s.key}
                    cx={xAt(active)}
                    cy={yAt(s.values[active] ?? 0)}
                    r={4}
                    fill={s.color}
                    stroke="var(--analytics-surface)"
                    strokeWidth={2}
                  />
                ))}
            </g>
          )}

        </svg>
      )}

      {active !== null && width > 0 && (
        <div
          className={classes.tooltip}
          style={{
            transform: `translate(${
              flip ? `calc(${tooltipLeft}px - 100% - 12px)` : `${tooltipLeft + 12}px`
            }, 4px)`,
          }}
          role="presentation"
        >
          <div className={classes.tooltipTitle}>
            {formatBucket(buckets[active], interval, "tooltip")}
          </div>
          {[...valueSeries, ...series.filter((s) => s.kind === "comparison")].map((s) => (
            <div key={s.key} className={classes.tooltipRow}>
              <span className={classes.lineKey} style={{ background: s.color }} />
              <span className={classes.tooltipValue}>
                {formatValue(s.values[active] ?? 0)}
              </span>
              <span className={classes.tooltipLabel}>
                {s.kind === "comparison" && s.buckets?.[active]
                  ? `${s.label} · ${formatBucket(s.buckets[active], interval)}`
                  : s.label}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className={classes.visuallyHidden}>
        <table>
          <caption>{ariaLabel}</caption>
          <thead>
            <tr>
              <th scope="col">{t("Date")}</th>
              {valueSeries.map((s) => (
                <th key={s.key} scope="col">
                  {s.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {buckets.map((bucket, index) => (
              <tr key={bucket}>
                <th scope="row">{formatBucket(bucket, interval, "tooltip")}</th>
                {valueSeries.map((s) => (
                  <td key={s.key}>{s.values[index] ?? 0}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
