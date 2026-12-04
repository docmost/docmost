import { Group, Paper } from "@mantine/core";
import { IconSettings, IconTags, IconTrash } from "@tabler/icons-react";
import {
  normalizeItemsByLabelAttributes,
  itemsByLabelSettingsKey,
  type ItemsByLabelAttributes,
} from "@docmost/editor-ext";
import {
  NodeViewWrapper,
  useEditorState,
  type NodeViewProps,
} from "@tiptap/react";
import { useContext, useEffect, useState } from "react";
import { useAtomValue } from "jotai";
import { useTranslation } from "react-i18next";
import { useLocation } from "react-router-dom";
import { PagesByLabelContext } from "./pages-by-label-context";
import { pageEditorBindingAtom } from "@/features/editor/atoms/editor-atoms";
import { PagesByLabelResults } from "./pages-by-label-results";
import { PagesByLabelSettings } from "./pages-by-label-settings";
import {
  PageListActionButton,
  PageListHeading,
  PageListLayout,
} from "../common/page-list-layout";
import classes from "../common/page-list.module.css";
import styles from "./pages-by-label.module.css";

export function PagesByLabelView({
  node,
  editor,
  getPos,
  updateAttributes,
  deleteNode,
}: NodeViewProps) {
  const { t } = useTranslation();
  const host = useContext(PagesByLabelContext);
  const { pathname } = useLocation();
  const binding = useAtomValue(pageEditorBindingAtom);
  const { editable: editorEditable, openOnInsert } = useEditorState({
    editor,
    selector: ({ editor }) => {
      const requested = itemsByLabelSettingsKey.getState(editor.state);
      return {
        editable: editor.isEditable,
        openOnInsert: typeof requested === "number" && requested === getPos(),
      };
    },
  });
  const editable =
    binding?.editor === editor ? binding.editable : editorEditable;
  const options = normalizeItemsByLabelAttributes(node.attrs);
  const [editing, setEditing] = useState<ItemsByLabelAttributes | null>(null);
  useEffect(() => {
    if (!editable) setEditing(null);
    else if (openOnInsert) {
      setEditing(normalizeItemsByLabelAttributes(node.attrs));
      editor.view.dispatch(
        editor.state.tr.setMeta(itemsByLabelSettingsKey, null),
      );
    }
  }, [node, editable, openOnInsert, editor]);
  if (/^\/(share|docs)(\/|$)/i.test(pathname)) return null;
  const name = host ? options.heading : options.heading || t("Pages by label");
  const heading = name && (
    <PageListHeading editor={editor} getPos={getPos}>
      {name}
    </PageListHeading>
  );
  if (!host) return <NodeViewWrapper>{heading}</NodeViewWrapper>;

  const editActions = editable && (
    <>
      {options.labels.length > 0 && (
        <PageListActionButton
          label={t("Pages by label settings")}
          icon={<IconSettings size={16} />}
          onClick={() => setEditing(options)}
        />
      )}
      <PageListActionButton
        label={t("Delete pages by label block")}
        icon={<IconTrash size={16} />}
        hoverColor="red"
        onClick={() => {
          if (editor.isEditable) deleteNode();
        }}
      />
    </>
  );
  return (
    <NodeViewWrapper
      data-type="items-by-label"
      contentEditable={false}
      className={classes.block + " " + styles.block}
      data-print-heading={options.heading || t("Pages by label")}
    >
      {options.labels.length ? (
        <PagesByLabelResults
          heading={heading}
          options={options}
          editActions={editActions}
        />
      ) : (
        <PageListLayout heading={heading} actions={editActions}>
          {editable ? (
            <Paper
              component="button"
              type="button"
              withBorder
              radius="md"
              p="xs"
              className={styles.chooseLabels}
              onClick={() => setEditing(options)}
            >
              <IconTags size={18} aria-hidden />
              {t("Choose labels")}
            </Paper>
          ) : (
            <Group gap="xs" className={classes.empty}>
              <IconTags size={18} aria-hidden />
              {t("No labels selected")}
            </Group>
          )}
        </PageListLayout>
      )}
      {editable && editing && (
        <PagesByLabelSettings
          initial={editing}
          onClose={() => setEditing(null)}
          onSave={(changes) => {
            if (editor.isEditable && Object.keys(changes).length) {
              const pos = getPos();
              const current =
                typeof pos === "number" && editor.state.doc.nodeAt(pos);
              if (current && current.type === node.type) {
                updateAttributes({
                  ...normalizeItemsByLabelAttributes(current.attrs),
                  ...changes,
                });
              }
            }
            setEditing(null);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}
