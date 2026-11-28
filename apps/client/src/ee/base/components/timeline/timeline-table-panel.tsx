import { memo } from "react";
import { ActionIcon, Tooltip, UnstyledButton } from "@mantine/core";
import { IconChevronsLeft, IconChevronsRight } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { IBaseProperty, IBaseRow } from "@/ee/base/types/base.types";
import {
  getDescriptor,
  systemAccessorFor,
} from "@/ee/base/property-types/property-type.registry";
import { CardField } from "@/ee/base/components/kanban/card-field/card-field";
import classes from "@/ee/base/styles/timeline.module.css";

type TimelineTableHeaderProps = {
  titleProperty: IBaseProperty | undefined;
  properties: IBaseProperty[];
  onHide: () => void;
};

export const TimelineTableHeader = memo(function TimelineTableHeader({
  titleProperty,
  properties,
  onHide,
}: TimelineTableHeaderProps) {
  const { t } = useTranslation();
  return (
    <div className={classes.tableHeader} data-timeline-table>
      <div className={classes.tableHeaderActions}>
        <Tooltip label={t("Hide table")} withinPortal>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={t("Hide table")}
            onClick={onHide}
          >
            <IconChevronsLeft size={16} />
          </ActionIcon>
        </Tooltip>
      </div>
      <div className={classes.tableColumns}>
        <TimelineColumnLabel property={titleProperty} fallback={t("Title")} />
        {properties.map((property) => (
          <TimelineColumnLabel key={property.id} property={property} />
        ))}
      </div>
    </div>
  );
});

function TimelineColumnLabel({
  property,
  fallback,
}: {
  property: IBaseProperty | undefined;
  fallback?: string;
}) {
  const TypeIcon = property ? getDescriptor(property.type)?.icon : undefined;
  return (
    <div className={classes.tableColumn}>
      {TypeIcon && <TypeIcon size={14} className={classes.tableColumnIcon} aria-hidden />}
      <span className={classes.tableColumnName}>{property?.name ?? fallback}</span>
    </div>
  );
}

export function TimelineShowTableButton({ onShow }: { onShow: () => void }) {
  const { t } = useTranslation();
  return (
    <div className={classes.showTable}>
      <div className={classes.showTableButton}>
        <Tooltip label={t("Show table")} withinPortal>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={t("Show table")}
            onClick={onShow}
          >
            <IconChevronsRight size={16} />
          </ActionIcon>
        </Tooltip>
      </div>
    </div>
  );
}

type TimelineTableCellProps = {
  row: IBaseRow;
  title: string;
  properties: IBaseProperty[];
  pageId: string;
  onOpen: (rowId: string) => void;
};

export function TimelineTableCell({
  row,
  title,
  properties,
  pageId,
  onOpen,
}: TimelineTableCellProps) {
  return (
    <div className={classes.tableCell}>
      <UnstyledButton className={classes.tableTitle} onClick={() => onOpen(row.id)}>
        {title}
      </UnstyledButton>
      {properties.map((property) => (
        <div key={property.id} className={classes.tableField}>
          <CardField
            property={property}
            value={systemAccessorFor(property.type)?.(row) ?? row.cells[property.id]}
            pageId={pageId}
            relation={row.relations?.[property.id]}
          />
        </div>
      ))}
    </div>
  );
}
