import { useState, useCallback, useEffect, useRef } from "react";
import { useAtom } from "jotai";
import { Menu, ActionIcon, Tooltip, Loader } from "@mantine/core";
import { IconPlus, IconArrowLeft } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { BaseViewType, IBase, ViewConfig } from "@/ee/base/types/base.types";
import { useCreateViewMutation } from "@/ee/base/queries/base-view-query";
import { activeViewIdAtomFamily } from "@/ee/base/atoms/base-atoms";
import { getDescriptor } from "@/ee/base/property-types/property-type.registry";
import { getCalendarDateProperties } from "@/ee/base/services/calendar-adapter";
import { useCreateCalendarDateProperty } from "@/ee/base/components/calendar/use-create-calendar-date-property";
import { useBaseEditable } from "@/ee/base/context/base-editable";
import { VIEW_TYPE_ICONS } from "@/ee/base/components/views/view-type-icon";
import {
  MAX_FORM_FIELDS,
  isFormFieldProperty,
} from "@/ee/base/components/form/form-definition";
import { usePageQuery } from "@/features/page/queries/page-query";
import { isBetaBaseForms } from "@/lib/config.ts";
import { Feature } from "@/ee/features";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { useUpgradeLabel } from "@/ee/hooks/use-upgrade-label";
import { UpgradeBadge } from "@/ee/components/upgrade-badge";

type Panel = "types" | "groupBy" | "calendarBy" | "timelineBy";

type ViewCreateMenuProps = {
  base: IBase;
  pageId: string;
};

export function ViewCreateMenu({ base, pageId }: ViewCreateMenuProps) {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const [panel, setPanel] = useState<Panel>("types");
  const dropdownRef = useRef<HTMLDivElement>(null);
  const createViewMutation = useCreateViewMutation();
  const editable = useBaseEditable();
  const hasTimeline = useHasFeature(Feature.BASE_TIMELINE);
  const upgradeLabel = useUpgradeLabel();
  const { createDateProperty, isCreating } = useCreateCalendarDateProperty(
    pageId,
    base.properties,
  );
  const { data: page } = usePageQuery({ pageId });
  const [, setActiveViewId] = useAtom(
    activeViewIdAtomFamily(pageId),
  ) as unknown as [string | null, (val: string | null) => void];

  const groupable = base.properties.filter(
    (p) => p.type === "select" || p.type === "status",
  );
  const dateProperties = getCalendarDateProperties(base.properties);
  const soleDateProperty =
    dateProperties.length === 1 && dateProperties[0].type === "date"
      ? dateProperties[0]
      : undefined;

  const close = useCallback(() => {
    setOpened(false);
    setPanel("types");
  }, []);

  const submitView = useCallback(
    (input: { name: string; type: BaseViewType; config?: ViewConfig }) => {
      createViewMutation.mutate(
        { pageId, ...input },
        { onSuccess: (created) => setActiveViewId(created.id) },
      );
      close();
    },
    [pageId, createViewMutation, setActiveViewId, close],
  );

  const handleCreateTable = useCallback(() => {
    submitView({ name: t("Table"), type: "table" });
  }, [submitView, t]);

  const handleBoardClick = useCallback(() => {
    if (groupable.length <= 1) {
      const config =
        groupable.length === 1
          ? { groupByPropertyId: groupable[0].id }
          : undefined;
      submitView({ name: t("Kanban"), type: "kanban", config });
    } else {
      setPanel("groupBy");
    }
  }, [groupable, submitView, t]);

  const handleCalendarByPick = useCallback(
    (propertyId: string) => {
      submitView({
        name: t("Calendar"),
        type: "calendar",
        config: { calendar: { datePropertyId: propertyId } },
      });
    },
    [submitView, t],
  );

  const handleCalendarClick = useCallback(() => {
    if (soleDateProperty) {
      handleCalendarByPick(soleDateProperty.id);
    } else {
      setPanel("calendarBy");
    }
  }, [soleDateProperty, handleCalendarByPick]);

  const handleTimelineByPick = useCallback(
    (propertyId: string) => {
      submitView({
        name: t("Timeline"),
        type: "timeline",
        config: { timeline: { datePropertyId: propertyId } },
      });
    },
    [submitView, t],
  );

  const handleTimelineClick = useCallback(() => {
    if (soleDateProperty) {
      handleTimelineByPick(soleDateProperty.id);
    } else {
      setPanel("timelineBy");
    }
  }, [soleDateProperty, handleTimelineByPick]);

  const handleDatePropertyPick =
    panel === "timelineBy" ? handleTimelineByPick : handleCalendarByPick;

  const handleCreateForm = useCallback(() => {
    const title = page?.title?.trim().slice(0, 300);
    submitView({
      name: t("Form"),
      type: "form",
      config: {
        form: {
          ...(title ? { title } : {}),
          fields: base.properties
            .filter(isFormFieldProperty)
            .slice(0, MAX_FORM_FIELDS)
            .map((property) => ({ propertyId: property.id })),
        },
      },
    });
  }, [base.properties, page?.title, submitView, t]);

  const handleGroupByPick = useCallback(
    (propertyId: string) => {
      submitView({
        name: t("Kanban"),
        type: "kanban",
        config: { groupByPropertyId: propertyId },
      });
    },
    [submitView, t],
  );

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      dropdownRef.current
        ?.querySelector<HTMLElement>("[data-menu-item]:not([data-disabled])")
        ?.focus();
    });
    return () => cancelAnimationFrame(raf);
  }, [panel]);

  return (
    <Menu
      opened={opened}
      onChange={(o) => {
        setOpened(o);
        if (!o) setPanel("types");
      }}
      position="bottom-start"
      shadow="md"
      width={200}
      withinPortal
      closeOnItemClick={false}
    >
      <Menu.Target>
        <Tooltip label={t("Add view")}>
          <ActionIcon variant="subtle" size="sm" color="gray" aria-label={t("Add view")}>
            <IconPlus size={14} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>

      <Menu.Dropdown ref={dropdownRef}>
        {panel === "types" && (
          <>
            <Menu.Item leftSection={<VIEW_TYPE_ICONS.table size={14} />} onClick={handleCreateTable}>
              {t("Table")}
            </Menu.Item>
            <Menu.Item leftSection={<VIEW_TYPE_ICONS.kanban size={14} />} onClick={handleBoardClick}>
              {t("Kanban")}
            </Menu.Item>
            <Menu.Item leftSection={<VIEW_TYPE_ICONS.calendar size={14} />} onClick={handleCalendarClick}>
              {t("Calendar")}
            </Menu.Item>
            <Tooltip label={upgradeLabel} disabled={hasTimeline} position="right">
              <Menu.Item
                leftSection={<VIEW_TYPE_ICONS.timeline size={14} />}
                rightSection={!hasTimeline && <UpgradeBadge label={t("Enterprise")} />}
                aria-disabled={!hasTimeline}
                style={{ opacity: hasTimeline ? undefined : 0.7 }}
                onClick={hasTimeline ? handleTimelineClick : undefined}
              >
                {t("Timeline")}
              </Menu.Item>
            </Tooltip>
            {isBetaBaseForms() && (
              <Menu.Item leftSection={<VIEW_TYPE_ICONS.form size={14} />} onClick={handleCreateForm}>
                {t("Form")}
              </Menu.Item>
            )}
          </>
        )}

        {panel === "groupBy" && (
          <>
            <Menu.Item leftSection={<IconArrowLeft size={14} />} onClick={() => setPanel("types")}>
              {t("Group by")}
            </Menu.Item>
            <Menu.Divider />
            {groupable.map((p) => {
              const Icon = getDescriptor(p.type)?.icon;
              return (
                <Menu.Item
                  key={p.id}
                  leftSection={Icon ? <Icon size={14} /> : undefined}
                  onClick={() => handleGroupByPick(p.id)}
                >
                  {p.name}
                </Menu.Item>
              );
            })}
          </>
        )}

        {(panel === "calendarBy" || panel === "timelineBy") && (
          <>
            <Menu.Item leftSection={<IconArrowLeft size={14} />} onClick={() => setPanel("types")}>
              {panel === "calendarBy" ? t("Calendar by") : t("Timeline by")}
            </Menu.Item>
            <Menu.Divider />
            {dateProperties.map((p) => {
              const Icon = getDescriptor(p.type)?.icon;
              return (
                <Menu.Item
                  key={p.id}
                  leftSection={Icon ? <Icon size={14} /> : undefined}
                  onClick={() => handleDatePropertyPick(p.id)}
                >
                  {p.name}
                </Menu.Item>
              );
            })}
            {editable && (
              <>
                {dateProperties.length > 0 && <Menu.Divider />}
                <Menu.Item
                  leftSection={isCreating ? <Loader size={14} /> : <IconPlus size={14} />}
                  disabled={isCreating}
                  onClick={() =>
                    createDateProperty((property) => handleDatePropertyPick(property.id))
                  }
                >
                  {t("Create date property")}
                </Menu.Item>
              </>
            )}
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}
