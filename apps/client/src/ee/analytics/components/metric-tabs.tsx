import { CSSProperties, KeyboardEvent, ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { IconArrowDownRight, IconArrowUpRight } from "@tabler/icons-react";
import classes from "@/ee/analytics/styles/analytics.module.css";
import {
  formatCount,
  formatPercent,
  percentChange,
} from "@/ee/analytics/lib/analytics-format";

export type MetricItem<K extends string> = {
  key: K;
  label: string;
  value: number;
  previous?: number | null;
  suffix?: ReactNode;
  formatValue?: (value: number) => string;
  lowerIsBetter?: boolean;
};

type DeltaProps = {
  current: number;
  previous: number | null | undefined;
  lowerIsBetter?: boolean;
};

export function Delta({ current, previous, lowerIsBetter }: DeltaProps) {
  const { t } = useTranslation();
  const change = percentChange(current, previous);

  if (previous === null || previous === undefined) return null;
  if (change === null) {
    return <span className={classes.delta}>{t("New activity")}</span>;
  }

  const direction = change > 0 ? "up" : change < 0 ? "down" : "flat";
  const amount = formatPercent(Math.abs(change));
  const label =
    direction === "up"
      ? t("Up {{amount}} from the previous period", { amount })
      : direction === "down"
        ? t("Down {{amount}} from the previous period", { amount })
        : t("No change from the previous period");

  const tone =
    direction === "flat"
      ? "flat"
      : (direction === "up") !== !!lowerIsBetter
        ? "good"
        : "bad";

  return (
    <span className={classes.delta} data-tone={tone} title={label}>
      {direction === "up" && <IconArrowUpRight size={14} aria-hidden />}
      {direction === "down" && <IconArrowDownRight size={14} aria-hidden />}
      <span aria-hidden>{direction === "flat" ? "0%" : amount}</span>
      <span className={classes.visuallyHidden}>{label}</span>
    </span>
  );
}

type MetricTabsProps<K extends string> = {
  items: MetricItem<K>[];
  value?: K;
  onChange?: (key: K) => void;
  ariaLabel: string;
};

export function MetricTabs<K extends string>({
  items,
  value,
  onChange,
  ariaLabel,
}: MetricTabsProps<K>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const interactive = !!onChange;

  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % items.length
        : event.key === "ArrowLeft"
          ? (index - 1 + items.length) % items.length
          : null;
    if (next === null) return;
    event.preventDefault();
    refs.current[next]?.focus();
    onChange?.(items[next].key);
  };

  return (
    <div
      className={classes.metricTabs}
      style={{ "--metric-count": items.length } as CSSProperties}
      role={interactive ? "tablist" : undefined}
      aria-label={ariaLabel}
    >
      {items.map((item, index) => {
        const active = interactive && item.key === value;
        const format = item.formatValue ?? formatCount;
        const content = (
          <>
            <span className={classes.metricLabel}>{item.label}</span>
            <span className={classes.metricValue}>
              {format(item.value)}
              {item.suffix && (
                <span className={classes.metricSuffix}>{item.suffix}</span>
              )}
            </span>
            <Delta
              current={item.value}
              previous={item.previous}
              lowerIsBetter={item.lowerIsBetter}
            />
          </>
        );

        if (!interactive) {
          return (
            <div key={item.key} className={classes.metricStatic}>
              {content}
            </div>
          );
        }

        return (
          <button
            key={item.key}
            ref={(element) => {
              refs.current[index] = element;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            data-active={active || undefined}
            className={classes.metricTab}
            onClick={() => onChange(item.key)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {content}
          </button>
        );
      })}
    </div>
  );
}
