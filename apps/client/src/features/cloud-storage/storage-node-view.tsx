import { useState } from "react";
import { Anchor, Paper, Stack, Text } from "@mantine/core";
import { FolderViewControl } from "@/features/integration/components/folder-view";
import { useFolderView } from "@/features/integration/hooks/use-folder-view";
import {
  FileBlockMenu,
  FileEmbed,
  FilePager,
  FilePlaceholder,
} from "@/features/integration/components/file-embed";
import { NodeViewWrapper, useEditorState, type NodeViewProps } from "@tiptap/react";
import {
  isCloudStorageProvider,
  sanitizeCloudStorageUrl,
  type CloudFileItem,
  type CloudStorageProvider,
} from "@docmost/editor-ext";
import { useTranslation } from "react-i18next";
import { PrintLabel } from "@/features/editor/components/common/print-label";
import { ResizableWrapper } from "@/features/editor/components/common/resizable-wrapper";
import { getIntegrationIcon } from "@/features/integration/components/integration-icons";
import { useStorageAccess, type StorageSession } from "./storage-access";
import { StorageBrowser } from "./storage-browser";
import { StoragePicker } from "./storage-picker";
import type { FileInsertMode } from "@/features/integration/types/integration.types";
import { useFilePicker } from "@/features/integration/hooks/use-file-picker";
import { replaceStorageSelection } from "./storage-editor";
import { OpenInApp } from "@/features/integration/components/file-preview";
import { StorageFrame } from "./storage-frame";
import { useStorageItem } from "./storage-preview";
import { providerNames, storageProblem, storageReferences, type StorageItem } from "./storage-service";
import { FileListSkeleton } from "@/features/integration/components/file-browser";
import { StorageState } from "./storage-state";
import classes from "./storage.module.css";

type ViewProps = NodeViewProps & { session: StorageSession; references: CloudFileItem[]; editable: boolean };

function useInsert({ editor, getPos, session }: ViewProps) {
  return (items: StorageItem[], mode: FileInsertMode) => {
    const pos = getPos();
    if (typeof pos === "number" && replaceStorageSelection(editor, pos, session.provider, items, mode))
      editor.commands.focus(undefined, { scrollIntoView: false });
  };
}

function FileBlock(props: ViewProps) {
  const { node, session, references, editable, selected, updateAttributes, deleteNode } = props;
  const { t } = useTranslation();
  const [picker, setPicker] = useFilePicker(props.editor, node.attrs.pendingKey);
  const [expanded, setExpanded] = useState(false);
  const [index, setIndex] = useState(0);
  const active = Math.min(index, references.length - 1);
  const insert = useInsert(props);
  const pickerDialog = editable && picker && (
    <StoragePicker
      session={session}
      onClose={() => setPicker(false)}
      onInsert={(items, mode) => {
        setPicker(false);
        setIndex(0);
        insert(items, mode);
      }}
    />
  );
  if (!references.length)
    return (
      <>
        <FilePlaceholder
          icon={getIntegrationIcon(session.provider, 20)}
          label={t("Choose from {{app}}", { app: providerNames[session.provider] })}
          onChoose={editable ? () => setPicker(true) : undefined}
        />
        {pickerDialog}
      </>
    );
  const item = references[active];
  const align = node.attrs.align;
  return (
    <>
      <div
        className={classes.frameContainer}
        style={{
          justifyContent: align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start",
        }}
      >
        <ResizableWrapper
          initialWidth={node.attrs.width || 800}
          initialHeight={node.attrs.height || 600}
          minWidth={240}
          minHeight={200}
          selected={selected}
          isEditable={editable}
          className={classes.resizable}
          onResize={(width, height) => {
            if (props.editor.isEditable) updateAttributes({ width, height });
          }}
        >
          <FileEmbed
            app={providerNames[session.provider]}
            icon={getIntegrationIcon(session.provider, 18)}
            pager={
              references.length > 1 && (
                <FilePager
                  index={active}
                  count={references.length}
                  previous={active > 0 ? () => setIndex(active - 1) : undefined}
                  next={active < references.length - 1 ? () => setIndex(active + 1) : undefined}
                />
              )
            }
            actions={
              editable && (
                <FileBlockMenu
                  choose={() => setPicker(true)}
                  remove={deleteNode}
                  mention={() =>
                    insert(
                      references.map((ref) => ({ ...ref, provider: session.provider, kind: "file" })),
                      "mention",
                    )
                  }
                />
              )
            }
          >
            <StorageFrame
              key={item.itemId}
              session={session}
              itemId={item.itemId}
              paused={expanded}
              onExpand={() => setExpanded(true)}
            />
          </FileEmbed>
        </ResizableWrapper>
      </div>
      {expanded && (
        <StorageFrame
          key={item.itemId}
          session={session}
          itemId={item.itemId}
          onClose={() => setExpanded(false)}
        />
      )}
      {pickerDialog}
    </>
  );
}

function FolderBlock(props: ViewProps) {
  const { session, references, editable, deleteNode } = props;
  const { t } = useTranslation();
  const item = useStorageItem(session, references[0].itemId, "folder");
  const folderView = useFolderView(props);
  const [preview, setPreview] = useState<string | null>(null);
  const insert = useInsert(props);
  if (item.isError)
    return (
      <StorageState
        provider={session.provider}
        problem={storageProblem(item.error)}
        retry={() => void item.refetch()}
      />
    );
  if (!item.isSuccess) return <FileListSkeleton />;
  const href = sanitizeCloudStorageUrl(item.data.webUrl, session.provider);
  return (
    <Paper withBorder className={classes.panel}>
      <div className={classes.header}>
        {getIntegrationIcon(session.provider, 20)}
        <Text component="span" size="sm" className={classes.name} fw={500} truncate>
          {t("{{app}} folder", { app: providerNames[session.provider] })}
        </Text>
        <FolderViewControl {...folderView} />
        <OpenInApp href={href} name={item.data.name} app={providerNames[session.provider]} />
        {editable && <FileBlockMenu remove={deleteNode} mention={() => insert([item.data], "mention")} />}
      </div>
      <StorageBrowser
        session={session}
        root={item.data}
        view={folderView.layout}
        onFile={(file) => setPreview(file.itemId)}
      />
      {preview && (
        <StorageFrame key={preview} session={session} itemId={preview} onClose={() => setPreview(null)} />
      )}
    </Paper>
  );
}

function StorageNode(props: NodeViewProps & { provider: CloudStorageProvider; references: CloudFileItem[] }) {
  const { node, editor, provider, references } = props;
  const { t } = useTranslation();
  const access = useStorageAccess(provider);
  const editable = !!useEditorState({ editor, selector: ({ editor }) => editor.isEditable });
  const folder = node.type.name === "cloudFolder";
  if (access.state === "loading") return <FileListSkeleton />;
  if (access.state === "static" || access.state === "not_installed")
    return (
      <Stack className={classes.placeholder} gap={4}>
        {references.map((item) => (
          <Anchor key={item.itemId} href={item.webUrl} target="_blank" rel="noopener noreferrer" size="sm">
            {t(folder ? "{{app}} folder" : "{{app}} file", { app: providerNames[provider] })}
          </Anchor>
        ))}
        {access.state === "not_installed" ? (
          <Text size="xs" c="dimmed">
            {t("{{app}} is unavailable in this workspace", { app: providerNames[provider] })}
          </Text>
        ) : (
          !references.length && (
            <Text size="sm" c="dimmed">
              {providerNames[provider]}
            </Text>
          )
        )}
      </Stack>
    );
  if (access.state === "error" || access.state === "needs_connection")
    return (
      <Paper withBorder className={classes.panel}>
        <StorageState
          provider={provider}
          problem={{
            code: access.state,
            integrationId: access.state === "needs_connection" ? access.integrationId : undefined,
          }}
          retry={access.state === "error" ? access.retry : undefined}
        />
      </Paper>
    );
  if (access.state !== "ready") return null;
  if (folder && !references.length)
    return (
      <Text size="sm" c="dimmed">
        {t("Folder unavailable")}
      </Text>
    );
  const childProps = { ...props, session: access.session, references, editable };
  return folder ? (
    <FolderBlock key={access.session.key + references[0].itemId} {...childProps} />
  ) : (
    <FileBlock key={access.session.key} {...childProps} />
  );
}

export function StorageNodeView(props: NodeViewProps) {
  const { t } = useTranslation();
  const { node } = props;
  const provider = node.attrs.provider;
  const known = isCloudStorageProvider(provider);
  const folder = node.type.name === "cloudFolder";
  const references = known ? storageReferences(folder ? [node.attrs] : node.attrs.items, provider) : [];
  return (
    <NodeViewWrapper className={classes.block} data-drag-handle contentEditable={false}>
      {known && (
        <>
          <div className="print-hide">
            <StorageNode {...props} provider={provider} references={references} />
          </div>
          {references.map((item) => (
            <PrintLabel
              key={item.itemId}
              label={t(folder ? "{{app}} folder: {{name}}" : "{{app}} file: {{name}}", {
                app: providerNames[provider],
                name: item.name || item.webUrl,
              })}
              href={item.webUrl}
            />
          ))}
        </>
      )}
    </NodeViewWrapper>
  );
}
