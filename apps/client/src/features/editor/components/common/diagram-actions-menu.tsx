import { useState } from "react";
import { ActionIcon, Menu, Tooltip } from "@mantine/core";
import {
  IconCursorText,
  IconDotsVertical,
  IconHistory,
} from "@tabler/icons-react";
import type { Editor } from "@tiptap/core";
import { useTranslation } from "react-i18next";
import type { DiagramType } from "@/features/attachments/types/attachment.types";
import { canEditDiagram } from "./diagram-editable";
import { diagramAttachmentName } from "./diagram-name";
import { DiagramNameDialog } from "./diagram-name-dialog";
import { useDiagramHistory } from "./use-diagram-history";

interface DiagramActionsMenuProps {
  editor: Editor;
  type: DiagramType;
  hasAttachment: boolean;
}

export function DiagramActionsMenu({
  editor,
  type,
  hasAttachment,
}: DiagramActionsMenuProps) {
  const { t } = useTranslation();
  const history = useDiagramHistory(editor, type);
  const [renameTarget, setRenameTarget] = useState<{
    attachmentId: string;
    fileName?: string;
  }>();

  function rename() {
    if (!canEditDiagram(editor)) return;
    const attrs = editor.getAttributes(type);
    if (attrs.attachmentId) {
      setRenameTarget({
        attachmentId: attrs.attachmentId,
        fileName: diagramAttachmentName(attrs),
      });
    }
  }

  const closeRename = () => setRenameTarget(undefined);

  return (
    <>
      {hasAttachment && (
        <Menu position="bottom-end" withinPortal={false}>
          <Menu.Target>
            <Tooltip
              label={t("More options")}
              position="top"
              withinPortal={false}
            >
              <ActionIcon
                size="lg"
                variant="subtle"
                aria-label={t("More options")}
              >
                <IconDotsVertical size={18} />
              </ActionIcon>
            </Tooltip>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item
              leftSection={<IconHistory size={16} />}
              aria-haspopup="dialog"
              onClick={history.open}
            >
              {t("Diagram history")}
            </Menu.Item>
            {editor.isEditable && (
              <Menu.Item
                leftSection={<IconCursorText size={16} />}
                aria-haspopup="dialog"
                onClick={rename}
              >
                {t("Rename diagram")}
              </Menu.Item>
            )}
          </Menu.Dropdown>
        </Menu>
      )}
      {history.dialog}
      {renameTarget && (
        <DiagramNameDialog
          editor={editor}
          type={type}
          {...renameTarget}
          onClose={closeRename}
          onAccept={closeRename}
        />
      )}
    </>
  );
}
