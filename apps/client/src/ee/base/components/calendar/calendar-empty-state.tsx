import { Button, Select, Stack } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";
import { IBase, IBaseView } from "@/ee/base/types/base.types";
import { useBaseEditable } from "@/ee/base/context/base-editable";
import {
  useUpdateCalendarConfig,
  useUpdateTimelineConfig,
} from "@/ee/base/queries/base-view-query";
import { getCalendarDateProperties } from "@/ee/base/services/calendar-adapter";
import { useCreateCalendarDateProperty } from "@/ee/base/components/calendar/use-create-calendar-date-property";
import { VIEW_TYPE_ICONS } from "@/ee/base/components/views/view-type-icon";

type CalendarEmptyStateProps = {
  base: IBase;
  view: IBaseView;
  pageId: string;
  variant?: "calendar" | "timeline";
};

export function CalendarEmptyState({
  base,
  view,
  pageId,
  variant = "calendar",
}: CalendarEmptyStateProps) {
  const { t } = useTranslation();
  const editable = useBaseEditable();
  const updateCalendarConfig = useUpdateCalendarConfig(pageId, view.id);
  const updateTimelineConfig = useUpdateTimelineConfig(pageId, view.id);
  const { createDateProperty, isCreating } = useCreateCalendarDateProperty(
    pageId,
    base.properties,
  );

  const isTimeline = variant === "timeline";
  const timelineEndId = view.config?.timeline?.endPropertyId;
  const chooseDateProperty = (datePropertyId: string) =>
    isTimeline
      ? updateTimelineConfig(
          datePropertyId === timelineEndId
            ? { datePropertyId, endPropertyId: null }
            : { datePropertyId },
        )
      : updateCalendarConfig({ datePropertyId });
  const configured = isTimeline
    ? view.config?.timeline?.datePropertyId
    : view.config?.calendar?.datePropertyId;
  const copy = isTimeline
    ? {
        title: configured
          ? t("This timeline's date property is no longer available.")
          : t("This timeline has no date property yet."),
        choose: t("Choose a date property to show records on the timeline."),
        create: t("Create a date property to show records on the timeline."),
        pickerLabel: t("Timeline by"),
      }
    : {
        title: configured
          ? t("This calendar's date property is no longer available.")
          : t("This calendar has no date property yet."),
        choose: t("Choose a date property to show records on the calendar."),
        create: t("Create a date property to show records on the calendar."),
        pickerLabel: t("Calendar by"),
      };
  const icon = VIEW_TYPE_ICONS[variant];
  const dateProperties = getCalendarDateProperties(base.properties);

  if (!editable) {
    return (
      <EmptyState
        icon={icon}
        title={copy.title}
        description={t("Records will appear here once someone with edit access chooses a date property.")}
      />
    );
  }

  const hasDateProperties = dateProperties.length > 0;

  return (
    <EmptyState
      icon={icon}
      title={copy.title}
      description={hasDateProperties ? copy.choose : copy.create}
      action={
        <Stack align="center" gap="xs" mt="xs">
          {hasDateProperties && (
            <Select
              aria-label={copy.pickerLabel}
              placeholder={t("Choose a property")}
              data={dateProperties.map((p) => ({ value: p.id, label: p.name }))}
              value={null}
              onChange={(value) => {
                if (value) chooseDateProperty(value);
              }}
              w={240}
            />
          )}
          <Button
            variant={hasDateProperties ? "subtle" : "light"}
            size="sm"
            leftSection={<IconPlus size={16} />}
            loading={isCreating}
            onClick={() => createDateProperty((property) => chooseDateProperty(property.id))}
          >
            {t("Create date property")}
          </Button>
        </Stack>
      }
    />
  );
}
