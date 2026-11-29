import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button, Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useUndoRescheduleMutation } from "@/ee/base/queries/base-row-query";
import type { RescheduleRowResult } from "@/ee/base/types/base.types";

const UNDO_AUTO_CLOSE_MS = 10_000;

type UseTimelineUndoArgs = { pageId: string; viewId: string };

export function useTimelineUndo({ pageId, viewId }: UseTimelineUndoArgs) {
  const { t } = useTranslation();
  const undoReschedule = useUndoRescheduleMutation().mutate;
  const id = `timeline-undo-${viewId}`;

  const dismissUndo = useCallback(() => {
    notifications.hide(id);
  }, [id]);

  useEffect(() => dismissUndo, [dismissUndo]);

  const showUndo = useCallback(
    (result: RescheduleRowResult, title: string) => {
      if (result.moved <= 0) return;
      const handleUndo = () =>
        undoReschedule(
          {
            pageId,
            viewId,
            rows: result.rows.map(({ rowId, before, after }) => ({ rowId, before, after })),
          },
          {
            onSuccess: ({ restored, skipped }) =>
              notifications.update({
                id,
                message:
                  skipped > 0
                    ? t("Restored {{restored}} tasks. {{skipped}} changed since and kept their dates.", {
                        restored,
                        skipped,
                      })
                    : t("Restored {{count}} tasks", { count: restored }),
                autoClose: 4000,
              }),
          },
        );
      notifications.show({
        id,
        autoClose: UNDO_AUTO_CLOSE_MS,
        message: (
          <Group justify="space-between" wrap="nowrap" gap="md">
            <Text size="sm">
              {t("Moved {{title}} and {{count}} waiting tasks", { title, count: result.moved })}
            </Text>
            <Button size="compact-sm" variant="light" onClick={handleUndo}>
              {t("Undo")}
            </Button>
          </Group>
        ),
      });
    },
    [id, pageId, viewId, t, undoReschedule],
  );

  return { showUndo, dismissUndo };
}
