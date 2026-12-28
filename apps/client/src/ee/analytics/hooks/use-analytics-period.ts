import { useMemo, useState } from "react";
import { useLocalStorage } from "@mantine/hooks";
import { useAtomValue } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import { isCloud } from "@/lib/config";
import { browserTimezone } from "../lib/analytics-format";
import type { AnalyticsDays } from "../types/analytics.types";

const DEFAULT_DAYS = 28;

export function useAnalyticsRetentionDays() {
  const workspace = useAtomValue(workspaceAtom);
  const { analyticsRetentionDays = 730 } = workspace ?? {};
  return isCloud()
    ? Math.min(analyticsRetentionDays ?? 365, 365)
    : analyticsRetentionDays;
}

export function useDashboardAnalyticsPeriod() {
  const [selected, setDays] = useState<AnalyticsDays>(90);
  return usePeriodControl(selected, setDays);
}

export function usePageAnalyticsPeriod() {
  const [selected, setDays] = useLocalStorage<AnalyticsDays>({
    key: "analytics-period",
    defaultValue: DEFAULT_DAYS,
    getInitialValueInEffect: false,
  });
  return usePeriodControl(selected, setDays);
}

function usePeriodControl(
  selected: AnalyticsDays,
  onChange: (days: AnalyticsDays) => void,
) {
  const maxDays = useAnalyticsRetentionDays();
  const options: AnalyticsDays[] = ([7, 28, 90, 365] as const).filter(
    (days) => maxDays === null || days <= maxDays,
  );
  options.push("all");
  const days = options.includes(selected) ? selected : DEFAULT_DAYS;
  const period = useMemo(() => ({ days, timezone: browserTimezone() }), [days]);
  return { period, control: { value: days, options, onChange } };
}
