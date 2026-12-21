import { type ComponentType, useRef, useState } from "react";
import { NodeViewProps, NodeViewWrapper, useEditorState } from "@tiptap/react";
import {
  ActionIcon,
  Button,
  Card,
  Group,
  Menu,
  Skeleton,
  Text,
  Tooltip,
} from "@mantine/core";
import {
  IconArrowAutofitHeight,
  IconArrowsDiagonal,
  IconCheck,
  IconCodeOff,
  IconDots,
  IconPencil,
  IconX,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import type { HtmlBlockAttributes, UploadTarget } from "@docmost/editor-ext";
import { useOpenHtmlBlockEditor } from "./html-block-editor-provider";
import { RadioMenuItem } from "@/components/ui/radio-menu-item";
import { Html5Icon } from "@/components/icons";
import { useCloseOnIframeFocus } from "@/features/editor/hooks/use-close-on-iframe-focus";
import { getEditorUploadTarget } from "@/features/editor/utils/upload-target";
import {
  htmlBlockQueryKey,
  useHtmlBlockContent,
} from "@/ee/html-block/queries/html-block-query";
import {
  copyPastedHtmlBlocks,
  htmlBlockCopyKey,
} from "@/ee/html-block/utils/copy-pasted-html-blocks";
import { useHtmlBlockScope } from "@/ee/html-block/html-block-scope";
import { useHtmlBlockAccess } from "@/ee/html-block/hooks/use-html-block-access";
import { HtmlBlockFrame } from "@/ee/html-block/components/html-block-frame";
import { HtmlBlockResizer } from "./html-block-resizer";
import { clampHtmlBlockFixedHeight } from "@/ee/html-block/utils/html-block-height";
import { isOwnedByTarget } from "@/ee/html-block/utils/html-block-owner";
import {
  HTML_BLOCK_DEFAULT_FIXED_HEIGHT,
  HTML_BLOCK_LOADING_HEIGHT,
} from "@/ee/html-block/html-block.constants";
import classes from "./html-block-view.module.css";

export function HtmlBlockView(props: NodeViewProps) {
  const { t } = useTranslation();
  const { node, editor, selected, getPos, updateAttributes, deleteNode } =
    props;
  const htmlBlockId: string | null = node.attrs.htmlBlockId ?? null;
  const fixedHeight = Number.isFinite(node.attrs.height)
    ? clampHtmlBlockFixedHeight(node.attrs.height)
    : null;
  const width =
    fixedHeight !== null &&
    Number.isSafeInteger(node.attrs.width) &&
    node.attrs.width > 0
      ? node.attrs.width
      : null;

  const scope = useHtmlBlockScope();
  const queryClient = useQueryClient();
  const access = useHtmlBlockAccess();
  const target = useEditorState({
    editor,
    selector: ({ editor }) =>
      editor?.isEditable ? getEditorUploadTarget(editor) : null,
  });
  const canEditHere = access.canEdit && !!target;

  // the server answers for share and public pages; signed-in views follow the workspace switch
  const switchedOff =
    !scope.shareId && !scope.spaceSlug && !scope.preloaded && !access.enabled;
  const { content, owner, revision, error } = useHtmlBlockContent(
    switchedOff || scope.history || node.attrs.copyToken ? null : htmlBlockId,
    node.attrs.revision,
  );

  const contentRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  useCloseOnIframeFocus(menuOpen, () => setMenuOpen(false));
  const openSession = useOpenHtmlBlockEditor();

  const openEditor = () => {
    const target = getEditorUploadTarget(editor);
    if (!openSession || !access.canEdit || !editor.isEditable || !target) {
      return;
    }
    if (htmlBlockId && !isOwnedByTarget(owner, target)) return;
    openSession({
      editor,
      getPos,
      blockId: htmlBlockId,
      revision,
      initialHtml: content ?? "",
      target,
    });
  };

  const updateBlock = (attrs: HtmlBlockAttributes) => {
    if (editor.isDestroyed || !editor.isEditable) return;
    updateAttributes(attrs);
  };

  const selectBlock = () => {
    const pos = getPos();
    if (typeof pos !== "number") return;
    editor
      .chain()
      .setNodeSelection(pos)
      .focus(undefined, { scrollIntoView: false })
      .run();
  };

  const fitToContent = () => {
    if (fixedHeight !== null) updateBlock({ width: null, height: null });
  };

  const enableResizing = () => {
    if (fixedHeight !== null) return;
    const renderedHeight = contentRef.current?.offsetHeight;
    updateBlock({
      width: null,
      height: clampHtmlBlockFixedHeight(
        renderedHeight || HTML_BLOCK_DEFAULT_FIXED_HEIGHT,
      ),
    });
  };

  const removeBlock = () => {
    if (editor.isEditable) deleteNode();
  };

  const renderBlock = () => {
    if (scope.history) {
      return (
        <HtmlBlockPlaceholder
          icon={Html5Icon}
          selected={selected}
          message={t(
            "Restoring this page keeps the latest HTML block content.",
          )}
        />
      );
    }

    if (!htmlBlockId) {
      if (!canEditHere) return null;
      return (
        <Card
          radius="md"
          p="xs"
          withBorder
          style={{
            display: "flex",
            justifyContent: "center",
            alignItems: "center",
          }}
          className={clsx(classes.emptyCard, {
            "ProseMirror-selectednode": selected,
          })}
          onClick={openEditor}
        >
          <div style={{ display: "flex", alignItems: "center" }}>
            <ActionIcon
              variant="transparent"
              color="gray"
              aria-label={t("Add HTML")}
            >
              <Html5Icon size={18} />
            </ActionIcon>
            <Text component="span" size="lg" c="dimmed">
              {t("Add HTML")}
            </Text>
          </div>
        </Card>
      );
    }

    if (switchedOff || error === "disabled") {
      return (
        <HtmlBlockPlaceholder
          icon={IconCodeOff}
          message={t("HTML blocks are turned off in this workspace.")}
          selected={selected}
        />
      );
    }

    // a PDF prints only the blocks the export could load
    if (scope.preloaded && content === undefined) return null;

    if (
      canEditHere &&
      (node.attrs.copyToken ||
        error === "unavailable" ||
        (owner && !isOwnedByTarget(owner, target)))
    ) {
      return (
        <HtmlBlockCopyPlaceholder
          target={target}
          htmlBlockId={htmlBlockId}
          copyToken={node.attrs.copyToken}
          unavailable={!!error}
          selected={selected}
          onRetry={() => {
            const pos = getPos();
            if (typeof pos !== "number" || !editor.isEditable) return;
            if (error && !node.attrs.copyToken) {
              void queryClient.invalidateQueries({
                queryKey: htmlBlockQueryKey(htmlBlockId),
              });
              return;
            }
            void copyPastedHtmlBlocks(editor, [{ pos, htmlBlockId }], target);
          }}
        />
      );
    }

    if (node.attrs.copyToken || error === "unavailable") {
      return (
        <HtmlBlockPlaceholder
          icon={Html5Icon}
          message={t("This HTML block isn't available.")}
          selected={selected}
        />
      );
    }

    if (content === undefined) {
      return (
        <Skeleton
          w={width ?? "100%"}
          maw="100%"
          mx="auto"
          height={fixedHeight ?? HTML_BLOCK_LOADING_HEIGHT}
          radius="md"
          role="status"
          aria-busy="true"
          aria-label={t("Loading HTML block")}
          className={clsx({ "ProseMirror-selectednode": selected })}
        />
      );
    }

    return (
      <HtmlBlockResizer
        width={width}
        height={fixedHeight}
        editable={canEditHere}
        selected={selected}
        menuOpen={menuOpen}
        onResize={updateBlock}
      >
        {canEditHere && (
          <div
            className={classes.controls}
            contentEditable={false}
            onMouseDown={(e) => e.preventDefault()}
          >
            <Tooltip label={t("Select HTML block")}>
              <Button
                variant="default"
                size="compact-xs"
                leftSection={<Html5Icon size={14} />}
                onClick={selectBlock}
                aria-label={t("Select HTML block")}
              >
                {t("HTML")}
              </Button>
            </Tooltip>

            <Tooltip label={t("Edit HTML")}>
              <ActionIcon
                variant="default"
                size="sm"
                onClick={openEditor}
                aria-label={t("Edit HTML")}
              >
                <IconPencil size={14} />
              </ActionIcon>
            </Tooltip>

            <Menu
              position="bottom-end"
              withinPortal
              opened={menuOpen}
              onChange={setMenuOpen}
              returnFocus={false}
            >
              <Menu.Target>
                <ActionIcon
                  variant="default"
                  size="sm"
                  aria-label={t("HTML block options")}
                >
                  <IconDots size={16} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  leftSection={<IconPencil size={14} />}
                  onClick={openEditor}
                >
                  {t("Edit HTML")}
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                  component={RadioMenuItem}
                  aria-checked={fixedHeight === null}
                  leftSection={<IconArrowAutofitHeight size={14} />}
                  rightSection={
                    fixedHeight === null ? (
                      <IconCheck size={14} aria-hidden />
                    ) : null
                  }
                  onClick={fitToContent}
                >
                  {t("Fit to content")}
                </Menu.Item>
                <Menu.Item
                  component={RadioMenuItem}
                  aria-checked={fixedHeight !== null}
                  leftSection={<IconArrowsDiagonal size={14} />}
                  rightSection={
                    fixedHeight !== null ? (
                      <IconCheck size={14} aria-hidden />
                    ) : null
                  }
                  onClick={enableResizing}
                >
                  {t("Resizable")}
                </Menu.Item>
                <Menu.Divider />
                <Menu.Item
                  leftSection={<IconX size={14} />}
                  onClick={removeBlock}
                >
                  {t("Remove from page")}
                </Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </div>
        )}

        <div
          ref={contentRef}
          className={clsx(classes.content, {
            "ProseMirror-selectednode": selected,
          })}
        >
          <HtmlBlockFrame
            html={content}
            height={fixedHeight === null ? null : "fill"}
            title={t("HTML block")}
          />
        </div>
      </HtmlBlockResizer>
    );
  };

  return <NodeViewWrapper data-drag-handle>{renderBlock()}</NodeViewWrapper>;
}

function HtmlBlockCopyPlaceholder({
  target,
  htmlBlockId,
  copyToken,
  selected,
  unavailable,
  onRetry,
}: {
  target: UploadTarget;
  htmlBlockId: string;
  copyToken?: string;
  selected: boolean;
  unavailable: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const copying = useIsFetching({
    queryKey: htmlBlockCopyKey(htmlBlockId, target, copyToken),
  });
  return (
    <HtmlBlockPlaceholder
      icon={Html5Icon}
      selected={selected}
      message={
        copying
          ? t("Copying HTML block…")
          : unavailable
            ? t("This HTML block isn't available.")
            : t("This HTML block still links to the original.")
      }
      action={
        <Button
          ml="xs"
          size="compact-sm"
          variant="default"
          loading={!!copying}
          onClick={onRetry}
        >
          {unavailable ? t("Try again") : t("Copy here")}
        </Button>
      }
    />
  );
}

type HtmlBlockPlaceholderProps = {
  icon: ComponentType<{ size?: number | string }>;
  message: string;
  selected: boolean;
  action?: React.ReactNode;
};

function HtmlBlockPlaceholder({
  icon: PlaceholderIcon,
  message,
  selected,
  action,
}: HtmlBlockPlaceholderProps) {
  return (
    <Card
      radius="md"
      p="xs"
      withBorder
      className={clsx({ "ProseMirror-selectednode": selected })}
    >
      <Group gap={0} justify="center" wrap="nowrap">
        <div className={classes.placeholderIcon} aria-hidden>
          <PlaceholderIcon size={18} />
        </div>
        <Text component="span" size="sm" c="dimmed">
          {message}
        </Text>
        {action}
      </Group>
    </Card>
  );
}
