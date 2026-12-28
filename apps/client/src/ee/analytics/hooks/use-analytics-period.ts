import { useMemo } from "react";
import { useLocalStorage } from "@mantine/hooks";
import { useAtomValue } from "jotai";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import { isCloud } from "@/lib/config";
import { browserTimezone } from "../lib/analytics-format";

export function useAnalyticsPeriod() {
  const workspace = useAtomValue(workspaceAtom);
  const retention = workspace?.settings?.analytics?.retentionDays ?? 365;
  const maxDays = isCloud() ? Math.min(retention, 365) : retention;
  const options = [7, 30, 90, 365, 730].filter((days) => days < maxDays);
  options.push(maxDays);
  const [selected, setDays] = useLocalStorage<number>({
    key: "analytics-period",
    defaultValue: 30,
    getInitialValueInEffect: false,
  });
  const value = Math.min(selected, maxDays);
  const days = options.includes(value) ? value : 30;
  const period = useMemo(() => ({ days, timezone: browserTimezone() }), [days]);
  return { period, control: { value: days, options, onChange: setDays } };
}
