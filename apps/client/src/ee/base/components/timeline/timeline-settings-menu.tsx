import { useState } from "react";
import {
  ActionIcon,
  Button,
  Popover,
  Select,
  Stack,
  Switch,
  Text,
  Tooltip,
} from "@mantine/core";
import { IconPlus, IconSettings } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import {
  IBase,
  IBaseView,
  RelationTypeOptions,
  TimelineDependencyShift,
} from "@/ee/base/types/base.types";
import { useCreatePropertyMutation } from "@/ee/base/queries/base-property-query";
import {
  isTimelineSourceEditable,
  resolveTimelineSource,
} from "@/ee/base/services/timeline-adapter";
import { useUpdateTimelineConfig } from "@/ee/base/queries/base-view-query";
import { getCalendarDateProperties } from "@/ee/base/services/calendar-adapter";
import { useCreateCalendarDateProperty } from "@/ee/base/components/calendar/use-create-calendar-date-property";

type TimelineSettingsMenuProps = {
  base: IBase;
  view: IBaseView;
  pageId: string;
};

const SHIFT_VALUES: TimelineDependencyShift[] = ["overlap", "keepGap", "none"];

export function TimelineSettingsMenu({ base, view, pageId }: TimelineSettingsMenuProps) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const updateTimelineConfig = useUpdateTimelineConfig(pageId, view.id);
  const { createDateProperty, isCreating } = useCreateCalendarDateProperty(
    pageId,
    base.properties,
  );
  const timelineConfig = view.config?.timeline;

  const dateProperties = getCalendarDateProperties(base.properties);
  const datePropertyId =
    dateProperties.find((p) => p.id === timelineConfig?.datePropertyId)?.id ?? null;
  const endProperties = base.properties.filter(
    (p) => p.type === "date" && p.id !== datePropertyId,
  );
  const endPropertyId =
    endProperties.find((p) => p.id === timelineConfig?.endPropertyId)?.id ?? null;
  const needsEndProperty = endProperties.length === 0;
  const hasStart = datePropertyId !== null;

  const createProperty = useCreatePropertyMutation();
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

  const handleDependenciesChange = (checked: boolean) => {
    if (!checked) {
      updateTimelineConfig({ dependencyPropertyId: null, dependencyShift: null });
      return;
    }
    if (selfRelations.length === 0) {
      createProperty.mutate(
        {
          pageId,
          name: t("Blocked by"),
          type: "relation",
          typeOptions: {
            targetBaseId: base.id,
            twoWay: true,
            inverseName: t("Blocking"),
            allowMultiple: true,
          },
        },
        {
          onSuccess: (created) =>
            updateTimelineConfig({ dependencyPropertyId: created.id }),
        },
      );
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

  const handleDatePropertyChange = (value: string | null) => {
    if (!value || value === datePropertyId) return;
    updateTimelineConfig(
      value === endPropertyId
        ? { datePropertyId: value, endPropertyId: null }
        : { datePropertyId: value },
    );
  };

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      shadow="md"
      // wide enough for the longest "When a task moves" choice
      width={300}
      withinPortal
      trapFocus
      closeOnEscape
      closeOnClickOutside
    >
      <Popover.Target>
        <Tooltip label={t("Timeline settings")}>
          <ActionIcon
            variant="subtle"
            size="sm"
            color="gray"
            aria-label={t("Timeline settings")}
            onClick={() => setOpened((o) => !o)}
          >
            <IconSettings size={16} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown p="xs">
        <Stack gap={8}>
          <Text size="xs" fw={600} c="dimmed">
            {t("Timeline by")}
          </Text>
          <Select
            size="xs"
            aria-label={t("Timeline by")}
            placeholder={t("Select a property")}
            nothingFoundMessage={t("No date properties")}
            data={dateProperties.map((p) => ({ value: p.id, label: p.name }))}
            value={datePropertyId}
            onChange={handleDatePropertyChange}
            allowDeselect={false}
            comboboxProps={{ withinPortal: false }}
          />
          <Button
            variant="subtle"
            color="gray"
            size="xs"
            justify="flex-start"
            leftSection={<IconPlus size={14} />}
            loading={isCreating}
            onClick={() =>
              createDateProperty((property) =>
                updateTimelineConfig({ datePropertyId: property.id }),
              )
            }
          >
            {t("Create date property")}
          </Button>
          <Switch
            size="xs"
            label={t("Separate end date")}
            description={needsEndProperty ? t("Needs another date property") : undefined}
            checked={endPropertyId !== null}
            disabled={needsEndProperty || !hasStart}
            onChange={(event) =>
              updateTimelineConfig({
                endPropertyId: event.currentTarget.checked ? endProperties[0].id : null,
              })
            }
          />
          {needsEndProperty && (
            <Button
              variant="subtle"
              color="gray"
              size="xs"
              justify="flex-start"
              leftSection={<IconPlus size={14} />}
              loading={isCreating}
              disabled={!hasStart}
              onClick={() =>
                createDateProperty((property) =>
                  updateTimelineConfig({ endPropertyId: property.id }),
                )
              }
            >
              {t("Create end date property")}
            </Button>
          )}
          {endPropertyId && (
            <>
              <Text size="xs" fw={600} c="dimmed">
                {t("End date")}
              </Text>
              <Select
                size="xs"
                aria-label={t("End date")}
                data={endProperties.map((p) => ({ value: p.id, label: p.name }))}
                value={endPropertyId}
                disabled={!hasStart}
                onChange={(value) => {
                  if (value && value !== endPropertyId) {
                    updateTimelineConfig({ endPropertyId: value });
                  }
                }}
                allowDeselect={false}
                comboboxProps={{ withinPortal: false }}
              />
            </>
          )}
          <Switch
            size="xs"
            label={t("Show table")}
            checked={timelineConfig?.showTable ?? true}
            onChange={(event) =>
              updateTimelineConfig({ showTable: event.currentTarget.checked })
            }
          />
          <Switch
            size="xs"
            label={t("Dependencies")}
            checked={dependencyPropertyId !== null}
            disabled={createProperty.isPending}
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
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
