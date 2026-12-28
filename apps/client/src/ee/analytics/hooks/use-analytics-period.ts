import { useMemo, useState } from "react";
import { useLocalStorage } from "@mantine/hooks";
import { useAtomValue } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import { isCloud } from "@/lib/config";
import { browserTimezone } from "../lib/analytics-format";
import type { AnalyticsDays } from "../types/analytics.types";

export function useAnalyticsRetentionDays() {
  const workspace = useAtomValue(workspaceAtom);
  const { analyticsRetentionDays = 730 } = workspace ?? {};
  return isCloud()
    ? Math.min(analyticsRetentionDays ?? 365, 365)
    : analyticsRetentionDays;
}

export function useWorkspaceAnalyticsPeriod() {
  const [selected, setDays] = useState<AnalyticsDays>(30);
  return usePeriodControl(selected, setDays);
}

export function useAnalyticsPeriod() {
  const [selected, setDays] = useLocalStorage<AnalyticsDays>({
    key: "analytics-period",
    defaultValue: 30,
    getInitialValueInEffect: false,
  });
  return usePeriodControl(selected, setDays);
}

function usePeriodControl(
  selected: AnalyticsDays,
  onChange: (days: AnalyticsDays) => void,
) {
  const maxDays = useAnalyticsRetentionDays();
  const options: AnalyticsDays[] = ([7, 30, 90, 365] as const).filter(
    (days) => maxDays === null || days <= maxDays,
  );
  options.push("all");
  const days = options.includes(selected) ? selected : 30;
  const period = useMemo(() => ({ days, timezone: browserTimezone() }), [days]);
  return { period, control: { value: days, options, onChange } };
}
