import { useCallback, useLayoutEffect, useState } from "react";
import {
  TIMELINE_DEFAULT_TABLE_WIDTH,
  TIMELINE_MAX_DEFAULT_TABLE_WIDTH,
  TIMELINE_MAX_TABLE_WIDTH,
  TIMELINE_MIN_TABLE_WIDTH,
  TIMELINE_PROPERTY_COLUMN_WIDTH,
  TIMELINE_TITLE_DEFAULT_WIDTH,
} from "@/ee/base/components/timeline/timeline.constants";

const TABLE_SHARE_LIMIT = 0.6;

type UseTimelineTableWidthArgs = {
  showTable: boolean;
  columnCount: number;
  scrollerWidth: number;
  savedWidth: number | undefined;
  onSave: (width: number) => void;
};

export type TimelineTableWidth = {
  tableWidth: number;
  maxTableWidth: number;
  resizeTable: (width: number) => void;
  endTableResize: (width: number | null) => void;
};

type TableResize = { width: number; committed: boolean };

const clampTableWidth = (width: number, maxWidth: number) =>
  Math.min(Math.max(width, TIMELINE_MIN_TABLE_WIDTH), maxWidth);

export function useTimelineTableWidth({
  showTable,
  columnCount,
  scrollerWidth,
  savedWidth,
  onSave,
}: UseTimelineTableWidthArgs): TimelineTableWidth {
  const [resize, setResize] = useState<TableResize | null>(null);
  useLayoutEffect(() => {
    setResize((current) => (current?.committed ? null : current));
  }, [savedWidth]);

  const defaultWidth = Math.min(
    Math.max(
      TIMELINE_TITLE_DEFAULT_WIDTH + TIMELINE_PROPERTY_COLUMN_WIDTH * columnCount,
      TIMELINE_DEFAULT_TABLE_WIDTH,
    ),
    TIMELINE_MAX_DEFAULT_TABLE_WIDTH,
  );
  const maxTableWidth = Math.max(
    TIMELINE_MIN_TABLE_WIDTH,
    Math.min(TIMELINE_MAX_TABLE_WIDTH, scrollerWidth * TABLE_SHARE_LIMIT),
  );
  const restingWidth = Math.round(clampTableWidth(savedWidth ?? defaultWidth, maxTableWidth));
  const tableWidth = showTable
    ? clampTableWidth(resize?.width ?? savedWidth ?? defaultWidth, maxTableWidth)
    : 0;

  const resizeTable = useCallback((width: number) => setResize({ width, committed: false }), []);
  const endTableResize = useCallback(
    (width: number | null) => {
      const next = width === null ? null : Math.round(clampTableWidth(width, maxTableWidth));
      if (next === null || next === restingWidth) {
        setResize((current) => (current?.committed ? current : null));
        return;
      }
      setResize({ width: next, committed: true });
      onSave(next);
    },
    [maxTableWidth, restingWidth, onSave],
  );

  return { tableWidth, maxTableWidth, resizeTable, endTableResize };
}
