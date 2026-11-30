import { useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Button, Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useUndoRescheduleMutation } from "@/ee/base/queries/base-row-query";
import type { RescheduleRowResult } from "@/ee/base/types/base.types";

const UNDO_AUTO_CLOSE_MS = 10_000;
const RESULT_AUTO_CLOSE_MS = 4000;

type UseTimelineUndoArgs = { pageId: string; viewId: string };

export function useTimelineUndo({ pageId, viewId }: UseTimelineUndoArgs) {
  const { t } = useTranslation();
  const undoReschedule = useUndoRescheduleMutation().mutateAsync;
  const id = `timeline-undo-${viewId}`;

  const dismissUndo = useCallback(() => {
    notifications.hide(id);
  }, [id]);

  useEffect(() => dismissUndo, [dismissUndo]);

  const showUndo = useCallback(
    (result: RescheduleRowResult, title: string) => {
      if (result.moved <= 0) return;
      let open = true;
      let undoing = false;
      const handleUndo = () => {
        if (undoing) return;
        undoing = true;
        undoReschedule({
          pageId,
          viewId,
          rows: result.rows.map(({ rowId, before, after }) => ({ rowId, before, after })),
        }).then(
          ({ restored, skipped }) => {
            const message =
              skipped > 0
                ? t("Restored {{restored}} tasks. {{skipped}} changed since and kept their dates.", {
                    count: restored,
                    restored,
                    skipped,
                  })
                : t("Restored {{count}} tasks", { count: restored });
            // a closed notice can't be updated, and a later drag's notice may hold its id
            if (open) notifications.update({ id, message, autoClose: RESULT_AUTO_CLOSE_MS });
            else notifications.show({ message, autoClose: RESULT_AUTO_CLOSE_MS });
          },
          () => {
            undoing = false;
          },
        );
      };
      notifications.show({
        id,
        autoClose: UNDO_AUTO_CLOSE_MS,
        onClose: () => {
          open = false;
        },
        message: (
          <Group justify="space-between" wrap="nowrap" gap="md">
            <Text size="sm">
              {t("Moved {{title}} and {{count}} waiting tasks", { title, count: result.moved })}
            </Text>
            <Button size="compact-sm" variant="light" style={{ flexShrink: 0 }} onClick={handleUndo}>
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
