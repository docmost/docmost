import {
  KeyboardEvent as ReactKeyboardEvent,
  memo,
  PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { ActionIcon, Tooltip, UnstyledButton } from "@mantine/core";
import {
  IconAdjustments,
  IconChevronsLeft,
  IconChevronsRight,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { IBase, IBaseProperty, IBaseRow, IBaseView } from "@/ee/base/types/base.types";
import {
  getDescriptor,
  systemAccessorFor,
} from "@/ee/base/property-types/property-type.registry";
import { CardField } from "@/ee/base/components/kanban/card-field/card-field";
import { TimelineTableProperties } from "@/ee/base/components/timeline/timeline-table-properties";
import { TIMELINE_MIN_TABLE_WIDTH } from "@/ee/base/components/timeline/timeline.constants";
import classes from "@/ee/base/styles/timeline.module.css";

const KEY_STEP_PX = 16;
const KEY_SETTLE_MS = 500;

type TimelineTableHeaderProps = {
  base: IBase;
  view: IBaseView;
  pageId: string;
  editable: boolean;
  titleProperty: IBaseProperty | undefined;
  properties: IBaseProperty[];
  onHide: () => void;
};

export const TimelineTableHeader = memo(function TimelineTableHeader({
  base,
  view,
  pageId,
  editable,
  titleProperty,
  properties,
  onHide,
}: TimelineTableHeaderProps) {
  const { t } = useTranslation();
  return (
    <div className={classes.tableHeader} data-timeline-table>
      <div className={classes.tableHeaderActions}>
        {editable && (
          <TimelineTableProperties base={base} view={view} pageId={pageId}>
            <Tooltip label={t("Table properties")} withinPortal>
              <ActionIcon
                variant="subtle"
                color="gray"
                size="sm"
                aria-label={t("Table properties")}
              >
                <IconAdjustments size={16} />
              </ActionIcon>
            </Tooltip>
          </TimelineTableProperties>
        )}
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

type TimelineTableResizerProps = {
  width: number;
  maxWidth: number;
  onResize: (width: number) => void;
  onResizeEnd: (width: number | null) => void;
};

export function TimelineTableResizer({
  width,
  maxWidth,
  onResize,
  onResizeEnd,
}: TimelineTableResizerProps) {
  const { t } = useTranslation();
  const [resizing, setResizing] = useState(false);
  const cancelRef = useRef<(() => void) | null>(null);
  const keyResizeRef = useRef<{ width: number; timer: ReturnType<typeof setTimeout> } | null>(null);
  const onResizeEndRef = useRef(onResizeEnd);
  useLayoutEffect(() => {
    onResizeEndRef.current = onResizeEnd;
  });

  const settleKeyResize = useCallback(() => {
    const pending = keyResizeRef.current;
    if (!pending) return;
    keyResizeRef.current = null;
    clearTimeout(pending.timer);
    onResizeEndRef.current(pending.width);
  }, []);

  useEffect(
    () => () => {
      cancelRef.current?.();
      settleKeyResize();
    },
    [settleKeyResize],
  );

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const step =
      event.key === "ArrowLeft" ? -KEY_STEP_PX : event.key === "ArrowRight" ? KEY_STEP_PX : 0;
    if (step === 0 || cancelRef.current) return;
    event.preventDefault();
    const next = Math.min(Math.max(width + step, TIMELINE_MIN_TABLE_WIDTH), maxWidth);
    onResize(next);
    if (keyResizeRef.current) clearTimeout(keyResizeRef.current.timer);
    keyResizeRef.current = { width: next, timer: setTimeout(settleKeyResize, KEY_SETTLE_MS) };
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || event.pointerType === "touch") return;
    cancelRef.current?.();
    settleKeyResize();
    const handle = event.currentTarget;
    const { pointerId, clientX: startX } = event;
    const startWidth = width;
    const bodyCursor = document.body.style.cursor;
    let next: number | null = null;

    const finish = () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerup", handleUp);
      window.removeEventListener("pointercancel", handleCancel);
      document.body.style.cursor = bodyCursor;
      delete document.body.dataset.timelineDragging;
      if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      cancelRef.current = null;
      setResizing(false);
    };

    const cancel = () => {
      finish();
      onResizeEndRef.current(null);
    };

    const handleMove = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      if ((e.buttons & 1) === 0) {
        cancel();
        return;
      }
      if (next === null && e.clientX === startX) return;
      next = startWidth + e.clientX - startX;
      onResize(next);
    };

    const handleUp = (e: PointerEvent) => {
      if (e.pointerId !== pointerId) return;
      finish();
      onResizeEndRef.current(next);
    };

    const handleCancel = (e: PointerEvent) => {
      if (e.pointerId === pointerId) cancel();
    };

    document.body.style.cursor = "col-resize";
    document.body.dataset.timelineDragging = "";
    window.addEventListener("pointermove", handleMove);
    window.addEventListener("pointerup", handleUp);
    window.addEventListener("pointercancel", handleCancel);
    handle.setPointerCapture(pointerId);
    cancelRef.current = cancel;
    setResizing(true);
  };

  return (
    <div className={classes.tableResizer}>
      <div
        className={classes.tableResizeHandle}
        role="separator"
        aria-orientation="vertical"
        aria-label={t("Resize table")}
        aria-valuenow={Math.round(width)}
        aria-valuemin={TIMELINE_MIN_TABLE_WIDTH}
        aria-valuemax={Math.round(maxWidth)}
        tabIndex={0}
        data-timeline-resize
        data-resizing={resizing || undefined}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onMouseDown={(event) => event.preventDefault()}
      />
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
