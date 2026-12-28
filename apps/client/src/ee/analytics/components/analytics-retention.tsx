import { useState } from "react";
import {
  Button,
  Group,
  NumberInput,
  Select,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { notifications } from "@mantine/notifications";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { SettingsRow } from "@/components/ui/settings-row";
import { Feature } from "@/ee/features";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import { updateWorkspace } from "@/features/workspace/services/workspace-service";
import { getApiErrorMessage } from "@/lib/api-error";
import { isCloud } from "@/lib/config";

type Unit = "days" | "months" | "years";

function toDays(amount: number, unit: Unit): number {
  if (unit === "years") return amount * 365;
  if (unit === "months") {
    return Math.floor(amount / 12) * 365 + (amount % 12) * 30;
  }
  return amount;
}

export default function AnalyticsRetention() {
  const { t } = useTranslation();
  const [workspace, setWorkspace] = useAtom(workspaceAtom);
  const hasAnalytics = useHasFeature(Feature.ANALYTICS);
  const upgradeLabel = useUpgradeLabel();
  const queryClient = useQueryClient();
  const cloud = isCloud();
  const retention = workspace?.settings?.analytics?.retentionDays ?? 365;
  const saved = cloud ? Math.min(retention, 365) : retention;
  const presets = [
    { value: "30", label: t("30 days") },
    { value: "90", label: t("90 days") },
    { value: "180", label: t("180 days") },
    { value: "365", label: t("12 months") },
    ...(!cloud ? [{ value: "730", label: t("24 months") }] : []),
  ];
  const savedPreset = presets.find(({ value }) => Number(value) === saved);
  const showYears = !cloud && !savedPreset && saved % 365 === 0;
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState<number | string>(
    savedPreset ? "" : showYears ? saved / 365 : saved,
  );
  const [unit, setUnit] = useState<Unit>(showYears ? "years" : "days");
  const days = typeof amount === "number" ? toDays(amount, unit) : NaN;
  const valid =
    Number.isSafeInteger(days) && days >= 30 && (!cloud || days <= 365);

  const { mutate, isPending } = useMutation({
    mutationFn: (analyticsRetentionDays: number) =>
      updateWorkspace({ analyticsRetentionDays }),
    onSuccess: (updatedWorkspace) => {
      setWorkspace(updatedWorkspace);
      setCustom(false);
      void queryClient.resetQueries({ queryKey: ["analytics"] });
      notifications.show({ message: t("Updated successfully") });
    },
    onError: (error) => {
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to update setting")),
        color: "red",
      });
    },
  });

  function save(next: number) {
    if (next === saved) {
      setCustom(false);
      return;
    }
    if (next > saved || cloud) {
      mutate(next);
      return;
    }
    modals.openConfirmModal({
      title: t("Shorten analytics retention?"),
      children: (
        <Text size="sm">
          {t(
            "The next cleanup will permanently delete analytics data older than {{count}} days.",
            { count: next },
          )}
        </Text>
      ),
      centered: true,
      labels: { confirm: t("Confirm"), cancel: t("Cancel") },
      confirmProps: { color: "red" },
      onConfirm: () => mutate(next),
    });
  }

  const label = t("Analytics retention");
  const disabled = !hasAnalytics || isPending;
  return (
    <SettingsRow
      label={label}
      description={
        cloud
          ? t("Limits report history. Older data is kept.")
          : t("Older analytics data is permanently deleted.")
      }
    >
      <Stack w={300} maw="100%" gap="xs">
        <Tooltip label={upgradeLabel} disabled={hasAnalytics}>
          <Select
            aria-label={label}
            value={custom ? "custom" : (savedPreset?.value ?? "custom")}
            data={[...presets, { value: "custom", label: t("Custom") }]}
            onChange={(value) => {
              if (value === "custom") setCustom(true);
              else if (value) save(Number(value));
            }}
            allowDeselect={false}
            checkIconPosition="right"
            disabled={disabled}
          />
        </Tooltip>
        {(custom || !savedPreset) && (
          <>
            <Group gap="xs" wrap="nowrap">
              <NumberInput<number>
                aria-label={t("Retention period")}
                value={amount}
                onChange={setAmount}
                min={unit === "days" ? 30 : 1}
                max={cloud ? 365 : undefined}
                clampBehavior="none"
                allowDecimal={false}
                allowNegative={false}
                hideControls
                disabled={disabled}
                suffix={cloud ? ` ${t("days")}` : undefined}
                flex={1}
                miw={0}
              />
              {!cloud && (
                <Select<Unit>
                  aria-label={t("Retention unit")}
                  data={[
                    { value: "days", label: t("days") },
                    { value: "months", label: t("months") },
                    { value: "years", label: t("years") },
                  ]}
                  value={unit}
                  onChange={(value) => value && setUnit(value)}
                  allowDeselect={false}
                  disabled={disabled}
                  w={114}
                />
              )}
              <Button
                onClick={() => save(days)}
                loading={isPending}
                disabled={disabled || !valid || days === saved}
              >
                {t("Save")}
              </Button>
            </Group>
            {(!valid || unit !== "days") && (
              <Text size="xs" c={!valid && amount !== "" ? "red" : "dimmed"}>
                {valid
                  ? t("{{count}} days", { count: days })
                  : cloud
                    ? t("Enter 30 to 365 days.")
                    : t("Enter at least 30 days.")}
              </Text>
            )}
          </>
        )}
      </Stack>
    </SettingsRow>
  );
}
