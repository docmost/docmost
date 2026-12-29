import { Select } from "@mantine/core";
import { IconCalendar } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { AnalyticsDays } from "../types/analytics.types";

type PeriodControlProps = {
  value: AnalyticsDays;
  options: AnalyticsDays[];
  onChange: (value: AnalyticsDays) => void;
};

export function PeriodControl({
  value,
  options,
  onChange,
}: PeriodControlProps) {
  const { t } = useTranslation();
  const labels: Record<AnalyticsDays, string> = {
    7: t("Last 7 days"),
    28: t("Last 28 days"),
    90: t("Last 90 days"),
    365: t("Last 12 months"),
    all: t("All time"),
  };

  return (
    <Select
      size="sm"
      w={180}
      leftSection={<IconCalendar size={16} aria-hidden />}
      leftSectionPointerEvents="none"
      value={String(value)}
      onChange={(next) => {
        const days = options.find((value) => String(value) === next);
        if (days !== undefined) onChange(days);
      }}
      allowDeselect={false}
      checkIconPosition="right"
      comboboxProps={{ position: "bottom-end" }}
      aria-label={t("Time period")}
      data={options.map((days) => ({
        value: String(days),
        label: labels[days],
      }))}
    />
  );
}
