import { Select } from "@mantine/core";
import { IconCalendar } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { AnalyticsPeriodDays } from "@/ee/analytics/types/analytics.types";

type PeriodControlProps = {
  value: AnalyticsPeriodDays;
  onChange: (value: AnalyticsPeriodDays) => void;
};

export function PeriodControl({ value, onChange }: PeriodControlProps) {
  const { t } = useTranslation();

  return (
    <Select
      size="sm"
      w={180}
      leftSection={<IconCalendar size={16} aria-hidden />}
      leftSectionPointerEvents="none"
      value={String(value)}
      onChange={(next) => {
        if (next) onChange(Number(next) as AnalyticsPeriodDays);
      }}
      allowDeselect={false}
      checkIconPosition="right"
      comboboxProps={{ position: "bottom-end" }}
      aria-label={t("Time period")}
      data={[
        { value: "7", label: t("Last 7 days") },
        { value: "30", label: t("Last 30 days") },
        { value: "90", label: t("Last 90 days") },
        { value: "365", label: t("Last 12 months") },
      ]}
    />
  );
}
