import { useTranslation } from "react-i18next";
import { IBase, IBaseView } from "@/ee/base/types/base.types";
import { useUpdateTimelineConfig } from "@/ee/base/queries/base-view-query";
import { KanbanCardProperties } from "@/ee/base/components/kanban/kanban-card-properties";

type TimelineTablePropertiesProps = {
  base: IBase;
  view: IBaseView;
  pageId: string;
  children: React.ReactNode;
};

export function TimelineTableProperties({
  base,
  view,
  pageId,
  children,
}: TimelineTablePropertiesProps) {
  const { t } = useTranslation();
  const updateTimelineConfig = useUpdateTimelineConfig(pageId, view.id);
  const tablePropertyIds = view.config?.timeline?.tablePropertyIds ?? [];

  return (
    <KanbanCardProperties
      base={base}
      view={view}
      pageId={pageId}
      title={t("Table properties")}
      visibleIds={tablePropertyIds}
      order={tablePropertyIds}
      onChangeVisible={(ids) => updateTimelineConfig({ tablePropertyIds: ids })}
      onChangeOrder={(ids) =>
        updateTimelineConfig({
          tablePropertyIds: ids.filter((id) => tablePropertyIds.includes(id)),
        })
      }
    >
      {children}
    </KanbanCardProperties>
  );
}
