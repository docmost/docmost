import { NodeViewProps, NodeViewWrapper, useEditorState } from "@tiptap/react";
import { FileBlockMenu, FilePlaceholder } from "@/features/integration/components/file-embed";
import { useSetAtom, type PrimitiveAtom } from "jotai";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { sanitizeMicrosoftFileItems, type MicrosoftFileItem } from "@docmost/editor-ext";
import { ResizableWrapper } from "../common/resizable-wrapper";
import { getIntegrationIcon } from "@/features/integration/components/integration-icons";
import { MicrosoftPickerModal } from "@/features/microsoft/picker/microsoft-picker-modal";
import { useFilePicker } from "@/features/integration/hooks/use-file-picker";
import { microsoftFullscreenAtom } from "@/features/microsoft/atoms/microsoft-atoms";
import type { FileInsertMode } from "@/features/integration/types/integration.types";
import type { M365Item } from "@/features/microsoft/types/microsoft.types";
import { replaceMicrosoftFileWithMentions } from "@/features/microsoft/utils/microsoft-mentions";
import clsx from "clsx";
import { PrintLabel } from "@/features/editor/components/common/print-label";
import { microsoftApp } from "@/features/microsoft/utils/microsoft-app";
import { FileCarousel } from "./file-carousel";
import classes from "./microsoft-file.module.css";

const JUSTIFY: Record<string, string> = { left: "flex-start", center: "center", right: "flex-end" };

export default function MicrosoftFileView(props: NodeViewProps) {
  const { t } = useTranslation();
  const { node, editor, selected, getPos, updateAttributes } = props;
  const items = sanitizeMicrosoftFileItems(node.attrs.items);
  const setFullscreen = useSetAtom(microsoftFullscreenAtom as PrimitiveAtom<MicrosoftFileItem | null>);
  const [pickerOpened, setPickerOpened] = useFilePicker(editor, node.attrs.pendingKey);
  const isEditable = useEditorState({ editor, selector: (ctx) => ctx.editor.isEditable });

  const handleSelect = useCallback(
    (picked: M365Item[], mode: FileInsertMode) => {
      const next: MicrosoftFileItem[] = picked.map((item) => ({
        driveId: item.driveId,
        itemId: item.itemId,
        webUrl: item.webUrl,
        name: item.name,
      }));
      setPickerOpened(false);
      if (mode === "embed") {
        updateAttributes({ items: next, pendingKey: null });
        return;
      }
      const pos = getPos();
      if (typeof pos === "number" && replaceMicrosoftFileWithMentions(editor, pos, next)) {
        editor.commands.focus(undefined, { scrollIntoView: false });
      }
    },
    [editor, getPos, setPickerOpened, updateAttributes],
  );

  const handleResize = useCallback(
    (width: number, height: number) => {
      if (editor.isDestroyed) return;
      updateAttributes({ width, height });
    },
    [editor, updateAttributes],
  );

  const handleMention = () => {
    const pos = getPos();
    if (typeof pos === "number" && replaceMicrosoftFileWithMentions(editor, pos, items)) {
      editor.commands.focus(undefined, { scrollIntoView: false });
    }
  };

  const handleDelete = () => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    editor.commands.setNodeSelection(pos);
    editor.commands.deleteSelection();
  };

  const picker =
    isEditable && pickerOpened ? (
      <MicrosoftPickerModal onClose={() => setPickerOpened(false)} onSelect={handleSelect} />
    ) : null;

  if (!items.length) {
    return (
      <NodeViewWrapper data-drag-handle className={classes.embedNodeView}>
        <FilePlaceholder
          icon={getIntegrationIcon("microsoft_365", 20)}
          label={t("Choose a SharePoint file")}
          onChoose={isEditable ? () => setPickerOpened(true) : undefined}
        />
        {picker}
      </NodeViewWrapper>
    );
  }

  return (
    <NodeViewWrapper data-drag-handle className={classes.embedNodeView}>
      <div
        className={clsx(classes.embedContainer, "print-hide")}
        style={{ justifyContent: JUSTIFY[node.attrs.align] ?? "center" }}
      >
        <ResizableWrapper
          initialWidth={node.attrs.width || 800}
          initialHeight={node.attrs.height || 600}
          minWidth={280}
          maxWidth={1200}
          minHeight={220}
          maxHeight={1200}
          onResize={handleResize}
          isEditable={isEditable}
          selected={selected}
          className={classes.embedWrapper}
        >
          <FileCarousel
            items={items}
            onFullscreen={setFullscreen}
            actions={
              isEditable && (
                <FileBlockMenu
                  choose={() => setPickerOpened(true)}
                  chooseLabel={t("Choose a SharePoint file")}
                  mention={handleMention}
                  remove={handleDelete}
                />
              )
            }
          />
        </ResizableWrapper>
      </div>
      {items.map((item) => (
        <PrintLabel
          key={`${item.driveId}:${item.itemId}`}
          label={t("{{app}} file: {{name}}", { app: microsoftApp(item.webUrl), name: item.name || item.webUrl })}
          href={item.webUrl}
        />
      ))}
      {picker}
    </NodeViewWrapper>
  );
}
