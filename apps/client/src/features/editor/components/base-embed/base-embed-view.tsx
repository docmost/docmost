import { NodeViewWrapper, NodeViewProps, useEditorState } from "@tiptap/react";
import { ActionIcon, Box, Menu, Text } from "@mantine/core";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BaseView } from "@/ee/base/components/base-view";
import { BaseTableSkeleton } from "@/ee/base/components/base-table-skeleton";
import { useBaseQuery } from "@/ee/base/queries/base-query";
import { getNotionViewFallback, pinOffsetWatcher } from "@docmost/editor-ext";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import { IconDots, IconLink, IconTable, IconX } from "@tabler/icons-react";
import { notifications } from "@mantine/notifications";
import { usePageQuery } from "@/features/page/queries/page-query";
import { useClipboard } from "@/hooks/use-clipboard";
import { getAppUrl } from "@/lib/config.ts";
import { buildPageUrl } from "@/features/page/page.utils.ts";
import classes from "./base-embed.module.css";
import { applyExtension } from "./base-embed.utils";

export function BaseEmbedView({ node, editor, deleteNode }: NodeViewProps) {
  const { t } = useTranslation();
  const pageId = node.attrs.pageId as string | null;
  const pendingKey = node.attrs.pendingKey as string | null;
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const hasBases = useHasFeature(Feature.BASES);
  const [menuOpen, setMenuOpen] = useState(false);
  // Suppress the query while the slash command awaits the server-assigned
  // pageId; useBaseQuery would otherwise fire with an empty key.
  const { data: base, isLoading, isError } = useBaseQuery(
    pendingKey ? "" : pageId ?? "",
  );
  const { data: page } = usePageQuery({ pageId: pageId ?? undefined });
  const viewId = base?.views.find((view) => view.id === node.attrs.viewId)?.id;
  const sourceView = getNotionViewFallback(node.attrs);
  const fallback = getNotionViewFallback(node.attrs, isError ? undefined : base?.views);
  const clipboard = useClipboard({ timeout: 500 });

  const isEditable = useEditorState({
    editor,
    selector: ({ editor }) => editor?.isEditable ?? false,
  });

  const handleCopyLink = () => {
    clipboard.copy(
      fallback?.href ?? (getAppUrl() + buildPageUrl(page.space?.slug, page.slugId, page.title)
        + (viewId ? `?view=${encodeURIComponent(viewId)}` : "")),
    );
    notifications.show({ message: t("Link copied") });
  };

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;

    const update = () => applyExtension(wrapper);
    update();

    const ro = new ResizeObserver(update);
    ro.observe(wrapper);
    // Sidebar collapse changes <main>'s left/width without resizing
    // the wrapper itself, so observe <main> too.
    const main = wrapper.closest("main");
    if (main) ro.observe(main);

    window.addEventListener("resize", update);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [isLoading, isError, pageId]);

  // Keep --editor-pin-offset published while the embed is mounted, so the
  // sticky column header clears the fixed toolbar even when this document
  // has no default ProseMirror table holding the watcher open.
  useEffect(() => {
    pinOffsetWatcher.acquire();
    return () => pinOffsetWatcher.release();
  }, []);

  // Error/invalid states render a compact message, not a tall reserved box.
  // The 200px min-height (which avoids a layout jump when the real table
  // mounts) is reserved only for the skeleton/loading/table states.
  const isCompact = !pendingKey && (!pageId || isError || !!fallback);

  // Also on the skeleton, so a placeholder stuck pending can still be removed.
  const showControls = isEditable;

  let content: React.ReactNode;
  if (pendingKey) {
    // Slash command inserted the embed and is awaiting the server's
    // assigned pageId. Match the shape the create endpoint will
    // return for an inline-embed (Title + Text 1 + Text 2, one
    // empty row — see BaseService.create's `defaults`) so the swap
    // to the real table doesn't visibly collapse a large fake table
    // down to a small empty one.
    content = <BaseTableSkeleton rows={1} columns={3} />;
  } else if (fallback && (!isLoading || !pageId)) {
    content = <a href={fallback.href}>{fallback.title}</a>;
  } else if (!pageId) {
    content = (
      <Box p="md">
        <Text c="red">Invalid base embed (missing page id)</Text>
      </Box>
    );
  } else if (isLoading) {
    content = (
      <Box p="md">
        <Text c="dimmed">Loading...</Text>
      </Box>
    );
  } else if (isError) {
    content = (
      <Box p="md" bg="gray.0" style={{ borderRadius: 8 }}>
        <Text c="dimmed">You don't have access to this base.</Text>
      </Box>
    );
  } else {
    content = (
      <BaseView
        pageId={pageId}
        initialViewId={node.attrs.viewId}
        sourceViewAttrs={sourceView ? node.attrs : undefined}
        embedded
        editable={hasBases && isEditable && (base?.permissions?.canEdit ?? false)}
      />
    );
  }

  return (
    <NodeViewWrapper
      className={classes.handleGutter}
      data-menu-open={menuOpen ? "true" : "false"}
    >
      {showControls && (
        <div
          className={classes.controls}
          contentEditable={false}
          onMouseDown={(e) => e.preventDefault()}
        >
          <Menu position="bottom-end" withinPortal onChange={setMenuOpen}>
            <Menu.Target>
              <ActionIcon
                variant="default"
                size="sm"
                aria-label={t("Base options")}
              >
                <IconDots size={16} />
              </ActionIcon>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Item
                leftSection={<IconLink size={14} />}
                disabled={!page && !fallback}
                onClick={handleCopyLink}
              >
                {t("Copy link")}
              </Menu.Item>
              <Menu.Item
                leftSection={<IconX size={14} />}
                onClick={() => deleteNode()}
              >
                {t("Remove from page")}
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </div>
      )}
      <div data-drag-preview hidden className={classes.dragPreview}>
        <IconTable size={16} />
        <span>{page?.title?.trim() || "Untitled base"}</span>
      </div>
      <div ref={wrapperRef} style={{ minHeight: isCompact ? undefined : 200 }}>
        {content}
      </div>
    </NodeViewWrapper>
  );
}
