import { Select, Switch, Text } from "@mantine/core";
import { useIsMutating } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { IBase, IBaseView, RelationTypeOptions, TimelineDependencyShift } from "@/ee/base/types/base.types";
import { useCreatePropertyMutation } from "@/ee/base/queries/base-property-query";
import { useUpdateTimelineConfig } from "@/ee/base/queries/base-view-query";
import { isTimelineSourceEditable, resolveTimelineSource } from "@/ee/base/services/timeline-adapter";

type TimelineDependencySettingsProps = {
  base: IBase;
  view: IBaseView;
  pageId: string;
  showSetupHint?: boolean;
};

const SHIFT_VALUES: TimelineDependencyShift[] = ["overlap", "keepGap", "none"];

export function TimelineDependencySettings({ base, view, pageId, showSetupHint }: TimelineDependencySettingsProps) {
  const { t } = useTranslation();
  const updateTimelineConfig = useUpdateTimelineConfig(pageId, view.id);
  const timelineConfig = view.config?.timeline;
  const mutationKey = ["timeline-dependency-property", pageId];
  const createProperty = useCreatePropertyMutation(mutationKey);
  const creating = useIsMutating({ mutationKey }) > 0;
  const selfRelations = base.properties.filter(
    (p) => p.type === "relation" && (p.typeOptions as Partial<RelationTypeOptions>)?.targetBaseId === base.id,
  );
  const dependencyPropertyId =
    selfRelations.find((p) => p.id === timelineConfig?.dependencyPropertyId)?.id ?? null;
  const dependencyShift = timelineConfig?.dependencyShift ?? "overlap";
  const source = resolveTimelineSource(base.properties, timelineConfig);
  const canShift = source !== null && isTimelineSourceEditable(source);
  const shiftLabels: Record<TimelineDependencyShift, string> = {
    overlap: t("Move waiting tasks only if they'd overlap"),
    keepGap: t("Move waiting tasks by the same amount"),
    none: t("Don't move waiting tasks"),
  };

  const handleDependenciesChange = async (checked: boolean) => {
    if (!checked) {
      updateTimelineConfig({ dependencyPropertyId: null, dependencyShift: null });
      return;
    }
    if (selfRelations.length === 0) {
      try {
        const property = await createProperty.mutateAsync({
          pageId,
          name: t("Blocked by"),
          type: "relation",
          typeOptions: {
            targetBaseId: base.id,
            twoWay: true,
            inverseName: t("Blocking"),
            allowMultiple: true,
          },
        });
        updateTimelineConfig({ dependencyPropertyId: property.id });
      } catch {
        // The property mutation displays the error.
      }
      return;
    }
    const usedElsewhere = base.views.find(
      (v) =>
        v.id !== view.id &&
        v.type === "timeline" &&
        selfRelations.some((p) => p.id === v.config?.timeline?.dependencyPropertyId),
    )?.config?.timeline?.dependencyPropertyId;
    updateTimelineConfig({
      dependencyPropertyId: usedElsewhere ?? selfRelations[0].id,
    });
  };

  const setupHint = dependencyPropertyId
    ? t("Drag a connector to another task to link them.")
    : selfRelations.length
      ? t("Use a relation in this base to link tasks.")
      : t("Add “{{blockedBy}}” and “{{blocking}}” properties.", {
          blockedBy: t("Blocked by"),
          blocking: t("Blocking"),
        });

  return (
    <>
      <Switch
        size="xs"
        label={t("Dependencies")}
        aria-label={t("Dependencies")}
        description={showSetupHint ? setupHint : undefined}
        checked={dependencyPropertyId !== null}
        disabled={creating}
        onChange={(event) => handleDependenciesChange(event.currentTarget.checked)}
      />
      {dependencyPropertyId && (
        <>
          <Text size="xs" fw={600} c="dimmed">
            {t("Waiting on")}
          </Text>
          <Select
            size="xs"
            aria-label={t("Waiting on")}
            data={selfRelations.map((p) => ({ value: p.id, label: p.name }))}
            value={dependencyPropertyId}
            onChange={(value) => {
              if (value && value !== dependencyPropertyId) {
                updateTimelineConfig({ dependencyPropertyId: value });
              }
            }}
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
          />
          <Text size="xs" fw={600} c="dimmed">
            {t("When a task moves")}
          </Text>
          <Select
            size="xs"
            aria-label={t("When a task moves")}
            data={SHIFT_VALUES.map((value) => ({ value, label: shiftLabels[value] }))}
            value={dependencyShift}
            disabled={!canShift}
            onChange={(value) => {
              if (value && value !== dependencyShift) {
                updateTimelineConfig({
                  dependencyShift: value as TimelineDependencyShift,
                });
              }
            }}
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
          />
        </>
      )}
    </>
  );
}
