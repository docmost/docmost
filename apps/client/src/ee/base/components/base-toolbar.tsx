import { useState, useCallback, useMemo } from "react";
import { useAtom, useSetAtom } from "jotai";
import { ActionIcon, Button, Tooltip, Badge } from "@mantine/core";
import { Table } from "@tanstack/react-table";
import {
  IconSortAscending,
  IconFilter,
  IconEye,
  IconEyeOff,
  IconDownload,
  IconUpload,
  IconArrowsDiagonal,
  IconLayoutColumns,
  IconAdjustments,
} from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";
import {
  IBase,
  IBaseRow,
  IBaseView,
  ViewSortConfig,
  FilterCondition,
  FilterGroup,
} from "@/ee/base/types/base.types";
import { useViewerDateContext } from "@/ee/base/hooks/use-viewer-date-context";
import { exportBaseToCsv } from "@/ee/base/services/base-service";
import { normalizeFilter } from "@/ee/base/queries/base-row-query";
import { getApiErrorMessage } from "@/lib/api-error";
import { useExportDisabled } from "@/ee/security/hooks/use-export-disabled";
import { useDisablePrint } from "@/ee/security/hooks/use-disable-print";
import { ViewTabs } from "@/ee/base/components/views/view-tabs";
import { ViewSortConfigPopover } from "@/ee/base/components/views/view-sort-config";
import { ViewFilterConfigPopover } from "@/ee/base/components/views/view-filter-config";
import { ViewPropertyVisibility } from "@/ee/base/components/views/view-property-visibility";
import { KanbanGroupByPicker } from "@/ee/base/components/kanban/kanban-group-by-picker";
import { KanbanCardProperties } from "@/ee/base/components/kanban/kanban-card-properties";
import { CalendarSettingsMenu } from "@/ee/base/components/calendar/calendar-settings-menu";
import { TimelineSettingsMenu } from "@/ee/base/components/timeline/timeline-settings-menu";
import { FormSettingsPopover } from "@/ee/base/components/form/form-settings-popover";
import { FormSharePopover } from "@/ee/base/components/form/form-share-popover";
import { BaseImportIndicator } from "@/ee/base/components/csv-import/base-import-indicator";
import {
  baseImportOpenedAtomFamily,
  formPreviewAtomFamily,
} from "@/ee/base/atoms/base-atoms";
import { useBaseEditable } from "@/ee/base/context/base-editable";
import { Feature } from "@/ee/features";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { useTranslation } from "react-i18next";
import classes from "@/ee/base/styles/grid.module.css";
import toolbarClasses from "@/ee/base/styles/base-toolbar.module.css";

type BaseToolbarProps = {
  base: IBase;
  activeView: IBaseView | undefined;
  views: IBaseView[];
  table?: Table<IBaseRow>;
  onViewChange: (viewId: string) => void;
  onAddView?: () => void;
  canAddView?: boolean;
  onPersistViewConfig: () => void;
  onDraftSortsChange: (sorts: ViewSortConfig[] | undefined) => void;
  onDraftFiltersChange: (filter: FilterGroup | undefined) => void;
  onExpand?: () => void;
  getViewShareUrl?: (viewId: string) => string | null;
};

export function BaseToolbar({
  base,
  activeView,
  views,
  table,
  onViewChange,
  onAddView,
  canAddView,
  onPersistViewConfig,
  onDraftSortsChange,
  onDraftFiltersChange,
  onExpand,
  getViewShareUrl,
}: BaseToolbarProps) {
  const { t } = useTranslation();
  const { exportDisabled, exportDisabledLabel } = useExportDisabled(
    base.spaceId,
  );
  useDisablePrint(exportDisabledLabel);
  const [sortOpened, setSortOpened] = useState(false);
  const [filterOpened, setFilterOpened] = useState(false);
  const [propertiesOpened, setPropertiesOpened] = useState(false);
  const [cardPropertiesOpened, setCardPropertiesOpened] = useState(false);
  const [exporting, setExporting] = useState(false);
  const setImportOpened = useSetAtom(baseImportOpenedAtomFamily(base.id));

  const isKanban = activeView?.type === "kanban";
  const isForm = activeView?.type === "form";
  const isCalendar = activeView?.type === "calendar";
  const isTimeline = activeView?.type === "timeline";
  const editable = useBaseEditable();
  const hasTimelineFeature = useHasFeature(Feature.BASE_TIMELINE);
  const showTimelineSettings = isTimeline && editable && hasTimelineFeature;
  const showCardProperties = isKanban || (isCalendar && editable) || showTimelineSettings;
  const cardPropertiesLabel = isTimeline ? t("Bar properties") : t("Card properties");
  const [formPreview, setFormPreview] = useAtom(
    formPreviewAtomFamily(activeView?.id ?? ""),
  );

  const viewFilter = activeView?.config?.filter;
  const viewer = useViewerDateContext();

  const handleExport = useCallback(async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await exportBaseToCsv(base.id, normalizeFilter(viewFilter), viewer);
    } catch (err) {
      notifications.show({
        color: "red",
        message: getApiErrorMessage(err, t("Failed to export CSV")),
      });
    } finally {
      setExporting(false);
    }
  }, [base.id, exporting, t, viewFilter, viewer]);

  const openToolbar = useCallback((panel: "sort" | "filter" | "properties") => {
    setSortOpened(panel === "sort" ? (v) => !v : false);
    setFilterOpened(panel === "filter" ? (v) => !v : false);
    setPropertiesOpened(panel === "properties" ? (v) => !v : false);
  }, []);

  const sorts = activeView?.config?.sorts ?? [];
  const conditions = useMemo<FilterCondition[]>(() => {
    const filter = activeView?.config?.filter;
    if (!filter || filter.op !== "and") return [];
    return filter.children.filter(
      (c): c is FilterCondition => !("children" in c),
    );
  }, [activeView?.config?.filter]);

  const hiddenPropertyCount = useMemo(() => {
    if (!table) return 0;
    const cols = table.getAllLeafColumns().filter((col) => col.id !== "__row_number");
    return cols.filter((col) => col.getCanHide() && !col.getIsVisible()).length;
  }, [table, table?.getState().columnVisibility]);

  const handleSortsChange = useCallback(
    (newSorts: ViewSortConfig[]) => {
      onDraftSortsChange(newSorts.length > 0 ? newSorts : undefined);
    },
    [onDraftSortsChange],
  );

  const handleFiltersChange = useCallback(
    (newConditions: FilterCondition[]) => {
      const filter: FilterGroup | undefined =
        newConditions.length > 0
          ? { op: "and", children: newConditions }
          : undefined;
      onDraftFiltersChange(filter);
    },
    [onDraftFiltersChange],
  );

  return (
    <div className={classes.toolbar}>
      <ViewTabs
        views={views}
        activeViewId={activeView?.id}
        pageId={base.id}
        onViewChange={onViewChange}
        onAddView={onAddView}
        base={base}
        canAddView={canAddView}
        getViewShareUrl={getViewShareUrl}
      />

      <div className={classes.toolbarRight}>
        <BaseImportIndicator pageId={base.id} />

        {editable && (
          <Tooltip label={t("Import CSV")}>
            <ActionIcon
              variant="subtle"
              size="sm"
              color="gray"
              onClick={() => setImportOpened(true)}
              aria-label={t("Import CSV")}
            >
              <IconUpload size={16} />
            </ActionIcon>
          </Tooltip>
        )}

        <Tooltip label={exportDisabledLabel ?? t("Export CSV")}>
          <ActionIcon
            variant="subtle"
            size="sm"
            color="gray"
            loading={exporting}
            onClick={exportDisabled ? undefined : handleExport}
            data-disabled={exportDisabled || undefined}
            aria-disabled={exportDisabled || undefined}
            aria-label={t("Export CSV")}
          >
            <IconDownload size={16} />
          </ActionIcon>
        </Tooltip>

        {!isForm && (
          <ViewFilterConfigPopover
            opened={filterOpened}
            onClose={() => setFilterOpened(false)}
            conditions={conditions}
            properties={base.properties}
            onChange={handleFiltersChange}
          >
            <Tooltip label={t("Filter")}>
              <ActionIcon
                aria-label={t("Filter")}
                variant="subtle"
                size="sm"
                color={conditions.length > 0 ? "blue" : "gray"}
                onClick={() => openToolbar("filter")}
              >
                <IconFilter size={16} />
                {conditions.length > 0 && (
                  <Badge
                    size="xs"
                    circle
                    color="blue"
                    className={toolbarClasses.badgeDot}
                  >
                    {conditions.length}
                  </Badge>
                )}
              </ActionIcon>
            </Tooltip>
          </ViewFilterConfigPopover>
        )}

        {isForm && activeView && editable && (
          <>
            <FormSettingsPopover pageId={base.id} view={activeView} />
            <Button
              size="compact-sm"
              variant="default"
              fw={500}
              leftSection={
                formPreview ? (
                  <IconEyeOff size={16} stroke={1.75} />
                ) : (
                  <IconEye size={16} stroke={1.75} />
                )
              }
              aria-pressed={formPreview}
              onClick={() => setFormPreview(!formPreview)}
            >
              {formPreview ? t("Exit preview") : t("Preview")}
            </Button>
            <FormSharePopover
              pageId={base.id}
              view={activeView}
              isRestricted={base.permissions?.hasRestriction}
            />
          </>
        )}

        {isKanban && activeView && (
          <KanbanGroupByPicker base={base} view={activeView} pageId={base.id}>
            <Tooltip label={t("Group by")}>
              <ActionIcon
                aria-label={t("Group by")}
                variant="subtle"
                size="sm"
                color="gray"
              >
                <IconLayoutColumns size={16} />
              </ActionIcon>
            </Tooltip>
          </KanbanGroupByPicker>
        )}

        {!isKanban && !isForm && !isCalendar && (
          <>
            <ViewSortConfigPopover
              opened={sortOpened}
              onClose={() => setSortOpened(false)}
              sorts={sorts}
              properties={base.properties}
              onChange={handleSortsChange}
            >
              <Tooltip label={t("Sort")}>
                <ActionIcon
                  aria-label={t("Sort")}
                  variant="subtle"
                  size="sm"
                  color={sorts.length > 0 ? "blue" : "gray"}
                  onClick={() => openToolbar("sort")}
                >
                  <IconSortAscending size={16} />
                  {sorts.length > 0 && (
                    <Badge
                      size="xs"
                      circle
                      color="blue"
                      className={toolbarClasses.badgeDot}
                    >
                      {sorts.length}
                    </Badge>
                  )}
                </ActionIcon>
              </Tooltip>
            </ViewSortConfigPopover>

            {table && !isTimeline && (
              <ViewPropertyVisibility
                opened={propertiesOpened}
                onClose={() => setPropertiesOpened(false)}
                table={table}
                properties={base.properties}
                onPersist={onPersistViewConfig}
              >
                <Tooltip label={t("Hide properties")}>
                  <ActionIcon
                    aria-label={t("Hide properties")}
                    variant="subtle"
                    size="sm"
                    color={hiddenPropertyCount > 0 ? "blue" : "gray"}
                    onClick={() => openToolbar("properties")}
                  >
                    <IconEye size={16} />
                    {hiddenPropertyCount > 0 && (
                      <Badge
                        size="xs"
                        circle
                        color="blue"
                        className={toolbarClasses.badgeDot}
                      >
                        {hiddenPropertyCount}
                      </Badge>
                    )}
                  </ActionIcon>
                </Tooltip>
              </ViewPropertyVisibility>
            )}
          </>
        )}

        {isCalendar && activeView && editable && (
          <CalendarSettingsMenu base={base} view={activeView} pageId={base.id} />
        )}

        {showTimelineSettings && activeView && (
          <TimelineSettingsMenu base={base} view={activeView} pageId={base.id} />
        )}

        {showCardProperties && activeView && (
          <KanbanCardProperties
            opened={cardPropertiesOpened}
            onClose={() => setCardPropertiesOpened(false)}
            base={base}
            view={activeView}
            pageId={base.id}
            title={cardPropertiesLabel}
          >
            <Tooltip label={cardPropertiesLabel}>
              <ActionIcon
                aria-label={cardPropertiesLabel}
                variant="subtle"
                size="sm"
                color="gray"
                onClick={() => setCardPropertiesOpened((v) => !v)}
              >
                <IconAdjustments size={16} />
              </ActionIcon>
            </Tooltip>
          </KanbanCardProperties>
        )}

        {onExpand && (
          <Tooltip label={t("Open as page")}>
            <ActionIcon
              aria-label={t("Open as page")}
              variant="subtle"
              size="sm"
              color="gray"
              onClick={onExpand}
            >
              <IconArrowsDiagonal size={16} />
            </ActionIcon>
          </Tooltip>
        )}
      </div>
    </div>
  );
}
