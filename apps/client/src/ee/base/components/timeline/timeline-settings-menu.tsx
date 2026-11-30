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
import type { IBase, IBaseView } from "@/ee/base/types/base.types";
import { TimelineDependencySettings } from "./timeline-dependency-settings";
import { useUpdateTimelineConfig } from "@/ee/base/queries/base-view-query";
import { getCalendarDateProperties } from "@/ee/base/services/calendar-adapter";
import { useCreateCalendarDateProperty } from "@/ee/base/components/calendar/use-create-calendar-date-property";

type TimelineSettingsMenuProps = {
  base: IBase;
  view: IBaseView;
  pageId: string;
};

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
          <TimelineDependencySettings base={base} view={view} pageId={pageId} />
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
}
