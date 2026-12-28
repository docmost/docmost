import { Select } from "@mantine/core";
import { IconCalendar } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";

type PeriodControlProps = {
  value: number;
  options: number[];
  onChange: (value: number) => void;
};

export function PeriodControl({
  value,
  options,
  onChange,
}: PeriodControlProps) {
  const { t } = useTranslation();
  const labels: Record<number, string> = {
    7: t("Last 7 days"),
    30: t("Last 30 days"),
    90: t("Last 90 days"),
    365: t("Last 12 months"),
    730: t("Last 24 months"),
  };

  return (
    <Select
      size="sm"
      w={180}
      leftSection={<IconCalendar size={16} aria-hidden />}
      leftSectionPointerEvents="none"
      value={String(value)}
      onChange={(next) => {
        if (next) onChange(Number(next));
      }}
      allowDeselect={false}
      checkIconPosition="right"
      comboboxProps={{ position: "bottom-end" }}
      aria-label={t("Time period")}
      data={options.map((days) => ({
        value: String(days),
        label:
          labels[days] ??
          (days % 365 === 0
            ? t("Last {{count}} years", { count: days / 365 })
            : t("Last {{count}} days", { count: days })),
      }))}
    />
  );
}
