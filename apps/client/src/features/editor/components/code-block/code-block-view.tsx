import { type EditorEvents, NodeViewContent, NodeViewProps, NodeViewWrapper, useEditorState } from "@tiptap/react";
import { ActionIcon, Group, Select, Text, Tooltip } from "@mantine/core";
import clsx from "clsx";
import { CopyButton } from "@/components/common/copy-button";
import { useLayoutEffect, useRef, useState } from "react";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import classes from "./code-block.module.css";
import { Suspense } from "react";
import { useTranslation } from "react-i18next";
import { lazyWithPrefetch } from "@/lib/lazy-prefetch.ts";

const MermaidView = lazyWithPrefetch(
  () => import("@/features/editor/components/code-block/mermaid-view.tsx"),
);

const AUTO_LANGUAGE = "auto";

export default function CodeBlockView(props: NodeViewProps) {
  const { t } = useTranslation();
  const { node, updateAttributes, extension, editor, getPos } = props;
  const { language } = node.attrs;
  const [languageValue, setLanguageValue] = useState<string | null>(
    language || null,
  );
  const [isSelected, setIsSelected] = useState(false);
  const isMermaid = language === "mermaid";
  const wasMermaid = useRef(isMermaid);

  // before paint, so a block that becomes mermaid does not hide its source for a frame
  useLayoutEffect(() => {
    // only mermaid hides its source, and finding a block's position is slow on long pages
    if (!isMermaid) {
      wasMermaid.current = false;
      return;
    }

    const updateSelection = () => {
      const { state } = editor;
      const { from, to } = state.selection;
      const pos = getPos();
      // Check if the selection intersects with the node's range
      const isNodeSelected =
        (from >= pos && from < pos + node.nodeSize) ||
        (to > pos && to <= pos + node.nodeSize);
      setIsSelected(isNodeSelected);
    };

    // the caret can already be in a block that just became mermaid
    if (!wasMermaid.current) updateSelection();
    wasMermaid.current = true;

    const showAtCaret = () => {
      // an unfocused page has its selection at the start, and a dropped block is selected whole
      if (editor.isFocused && editor.state.selection.empty) updateSelection();
    };

    // menus and the title focus the editor without moving the caret, then scroll to it
    const onScrollToCaret = ({ transaction }: EditorEvents["transaction"]) => {
      const { scrolledIntoView, selectionSet, docChanged } = transaction;
      if (scrolledIntoView && !selectionSet && !docChanged) showAtCaret();
    };

    // Tab focuses the page without even a scroll
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === "Tab") showAtCaret();
    };

    // a new block mounts after the caret moved into it
    showAtCaret();

    editor.on("selectionUpdate", updateSelection);
    editor.on("transaction", onScrollToCaret);
    document.addEventListener("keyup", onKeyUp);
    return () => {
      editor.off("selectionUpdate", updateSelection);
      editor.off("transaction", onScrollToCaret);
      document.removeEventListener("keyup", onKeyUp);
    };
  }, [editor, isMermaid, getPos(), node.nodeSize]);

  const isEditable = useEditorState({
    editor,
    selector: ({ editor }) => editor?.isEditable ?? false,
  });

  function changeLanguage(value: string | null) {
    const language = value === AUTO_LANGUAGE ? null : value;
    setLanguageValue(language);
    updateAttributes({
      language: language,
    });
  }

  const isSourceHidden =
    isMermaid && (!isEditable || !isSelected) && node.textContent.length > 0;

  const menu = (
    <Group
      gap={2}
      justify="flex-end"
      contentEditable={false}
      className={clsx(
        classes.menuGroup,
        isSourceHidden ? classes.menuRow : classes.menuFloat,
      )}
    >
      {isEditable ? (
        <Select
          aria-label={t("Language")}
          placeholder="auto"
          checkIconPosition="right"
          data={[
            AUTO_LANGUAGE,
            ...extension.options.lowlight.listLanguages().sort(),
          ]}
          value={languageValue ?? AUTO_LANGUAGE}
          onChange={changeLanguage}
          allowDeselect={false}
          searchable
          size="xs"
          w={120}
          classNames={{ wrapper: classes.languageSelect }}
          // closed dropdowns stay mounted by default: one hidden list of every language per code block
          comboboxProps={{ keepMounted: false }}
        />
      ) : (
        language && (
          <Text
            span
            fz="xs"
            px={6}
            c="var(--dds-text-tertiary, var(--mantine-color-dimmed))"
          >
            {language}
          </Text>
        )
      )}

      <CopyButton value={node?.textContent} timeout={2000}>
        {({ copied, copy }) => (
          <Tooltip
            label={copied ? t("Copied") : t("Copy")}
            withArrow
            position="right"
          >
            <ActionIcon
              size={24}
              color={copied ? "teal" : "gray"}
              variant="subtle"
              onClick={copy}
              aria-label={copied ? t("Copied") : t("Copy")}
            >
              {copied ? <IconCheck size={16} /> : <IconCopy size={16} />}
            </ActionIcon>
          </Tooltip>
        )}
      </CopyButton>
    </Group>
  );

  return (
    <NodeViewWrapper className="codeBlock">
      {isSourceHidden && menu}

      <pre spellCheck="false" hidden={isSourceHidden}>
        {!isSourceHidden && menu}
        {/* @ts-ignore */}
        <NodeViewContent as="code" className={`language-${language}`} />
      </pre>

      {language === "mermaid" && (
        <Suspense fallback={null}>
          <MermaidView props={props} />
        </Suspense>
      )}
    </NodeViewWrapper>
  );
}
