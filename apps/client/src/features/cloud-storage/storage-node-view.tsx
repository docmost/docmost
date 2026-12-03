import { useEffect, useState } from "react";
import { ActionIcon, Anchor, Group, Menu, Stack, Text, UnstyledButton } from "@mantine/core";
import { IconAt, IconChevronLeft, IconChevronRight, IconDots, IconExternalLink, IconLayoutGrid, IconList, IconReplace, IconTrash } from "@tabler/icons-react";
import { NodeViewWrapper, useEditorState, type NodeViewProps } from "@tiptap/react";
import { isCloudStorageProvider, sanitizeCloudFileItems, sanitizeCloudStorageUrl, type CloudFileItem, type CloudStorageProvider } from "@docmost/editor-ext";
import { useTranslation } from "react-i18next";
import { ResizableWrapper } from "@/features/editor/components/common/resizable-wrapper";
import { getIntegrationIcon } from "@/features/integration/components/integration-icons";
import { useStorageAccess, type StorageSession } from "./storage-access";
import { StorageBrowser } from "./storage-browser";
import { StoragePicker } from "./storage-picker";
import { consumeStoragePicker, replaceStorageSelection, type StorageInsertMode } from "./storage-editor";
import { StorageFrame, StoragePreviewDialog, useStorageItem } from "./storage-frame";
import { providerNames, storageProblem, type StorageItem } from "./storage-service";
import { StorageSkeleton, StorageState } from "./storage-state";
import classes from "./storage.module.css";

type ViewProps = NodeViewProps & { session: StorageSession; references: CloudFileItem[]; editable: boolean };
function Actions({ mention, remove, choose }: { mention: () => void; remove: () => void; choose?: () => void }) {
  const { t } = useTranslation();
  return <Menu position="bottom-end">
    <Menu.Target><ActionIcon size="sm" variant="subtle" color="gray" aria-label={t("Block options")}><IconDots size={16}/></ActionIcon></Menu.Target>
    <Menu.Dropdown>
      {choose && <Menu.Item leftSection={<IconReplace size={15}/>} onClick={choose}>{t("Choose files or folders")}</Menu.Item>}
      <Menu.Item leftSection={<IconAt size={15}/>} onClick={mention}>{t("Convert to mention")}</Menu.Item>
      <Menu.Item leftSection={<IconTrash size={15}/>} color="red" onClick={remove}>{t("Delete")}</Menu.Item>
    </Menu.Dropdown>
  </Menu>;
}

function useInsert({ editor, getPos, session }: ViewProps) {
  return (items: StorageItem[], mode: StorageInsertMode) => {
    const pos = getPos();
    if (typeof pos === "number" && replaceStorageSelection(editor, pos, session.provider, items, mode))
      editor.commands.focus(undefined, {scrollIntoView:false});
  };
}

function FileBlock(props: ViewProps) {
  const { node, session, references, editable, selected, updateAttributes, deleteNode } = props;
  const { t } = useTranslation();
  const [picker, setPicker] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [index, setIndex] = useState(0);
  const active = Math.min(index, references.length - 1);
  const insert = useInsert(props);
  useEffect(() => {
    if (editable && consumeStoragePicker(node.attrs.pendingKey)) setPicker(true);
  }, [editable, node.attrs.pendingKey]);
  const pickerDialog = editable && picker && <StoragePicker session={session} onClose={() => setPicker(false)} onInsert={(items, mode) => {
    setPicker(false); setIndex(0); insert(items, mode);
  }}/>;
  if (!references.length) return <>
    <UnstyledButton disabled={!editable} className={classes.placeholder} onClick={() => setPicker(true)}>
      <Group justify="center" gap="xs">{getIntegrationIcon(session.provider,20)}
        <Text component="span" size="sm" c="dimmed">{editable ? t("Choose from {{app}}", {app:providerNames[session.provider]}) : t("No file selected")}</Text>
      </Group>
    </UnstyledButton>{pickerDialog}
  </>;
  const item = references[active];
  const align = node.attrs.align;
  return <>
    <div className={classes.frameContainer} style={{justifyContent: align === "right" ? "flex-end" : align === "center" ? "center" : "flex-start"}}>
      <ResizableWrapper initialWidth={node.attrs.width || 800} initialHeight={node.attrs.height || 600}
        minWidth={240} minHeight={200} selected={selected} isEditable={editable} className={classes.resizable}
        onResize={(width,height) => { if (props.editor.isEditable) updateAttributes({width,height}); }}>
        <div className={classes.frame}>
          <StorageFrame key={item.itemId} session={session} itemId={item.itemId} paused={expanded} onExpand={() => setExpanded(true)}/>
          <div className={classes.footer}>
            <Group gap={6}>{getIntegrationIcon(session.provider,18)}<Text size="xs" c="dimmed">{providerNames[session.provider]}</Text></Group>
            <Group gap={4}>
              {references.length > 1 && <>
                <ActionIcon size="sm" variant="subtle" color="gray" aria-label={t("Previous file")} disabled={active === 0} onClick={() => setIndex(active-1)}><IconChevronLeft size={16}/></ActionIcon>
                <Text size="xs" c="dimmed" aria-live="polite">{active+1} / {references.length}</Text>
                <ActionIcon size="sm" variant="subtle" color="gray" aria-label={t("Next file")} disabled={active === references.length-1} onClick={() => setIndex(active+1)}><IconChevronRight size={16}/></ActionIcon>
              </>}
              {editable && <Actions choose={() => setPicker(true)} remove={deleteNode}
                mention={() => insert(references.map(ref => ({...ref,provider:session.provider,kind:"file"})), "mention")}/>}
            </Group>
          </div>
        </div>
      </ResizableWrapper>
    </div>
    {expanded && <StoragePreviewDialog session={session} itemId={item.itemId} onClose={() => setExpanded(false)}/>}
    {pickerDialog}
  </>;
}

function FolderBlock(props: ViewProps) {
  const { session, references, node, editable, updateAttributes, deleteNode } = props;
  const { t } = useTranslation();
  const item = useStorageItem(session, references[0].itemId, "folder");
  const [override, setOverride] = useState<"list" | "gallery" | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const insert = useInsert(props);
  const view = (!editable && override) || (node.attrs.view === "gallery" ? "gallery" : "list");
  const changeView = (value: "list" | "gallery") => {
    if (props.editor.isEditable) { setOverride(null); updateAttributes({view:value}); }
    else setOverride(value);
  };
  if (item.isError) return <StorageState provider={session.provider} problem={storageProblem(item.error)} retry={() => void item.refetch()}/>;
  if (!item.isSuccess) return <StorageSkeleton/>;
  const href = sanitizeCloudStorageUrl(item.data.webUrl, session.provider);
  return <div className={classes.panel}>
    <div className={classes.header}>
      {getIntegrationIcon(session.provider,20)}
      <Text size="sm" className={classes.name} fw={500}>{t("{{app}} folder", {app:providerNames[session.provider]})}</Text>
      <Group gap={2} role="group" aria-label={t("Folder view")}>
        {(["list","gallery"] as const).map(value => { const Icon = value === "list" ? IconList : IconLayoutGrid;
          const label = value === "list" ? t("List view") : t("Gallery view");
          return <ActionIcon key={value} size="sm" variant={view === value ? "light" : "subtle"} color="gray" aria-label={label} title={label} aria-pressed={view === value} onClick={() => changeView(value)}><Icon size={16}/></ActionIcon>;
        })}
      </Group>
      {href && <ActionIcon size="sm" color="gray" variant="subtle" component="a" href={href} target="_blank" rel="noopener noreferrer"
        title={t("Open in {{app}}", {app:providerNames[session.provider]})} aria-label={t("Open in {{app}}", {app:providerNames[session.provider]})}><IconExternalLink size={15}/></ActionIcon>}
      {editable && <Actions remove={deleteNode} mention={() => insert([item.data], "mention")}/>}
    </div>
    <StorageBrowser session={session} root={item.data} view={view} onFile={file => setPreview(file.itemId)}/>
    {preview && <StoragePreviewDialog session={session} itemId={preview} onClose={() => setPreview(null)}/>}
  </div>;
}

function StorageNode(props: NodeViewProps & { provider: CloudStorageProvider }) {
  const { node, editor, provider } = props;
  const { t } = useTranslation();
  const access = useStorageAccess(provider);
  const editable = !!useEditorState({editor, selector: ({editor}) => editor.isEditable});
  const folder = node.type.name === "cloudFolder";
  const references = sanitizeCloudFileItems(folder ? [node.attrs] : node.attrs.items,provider);
  if (access.state === "loading") return <StorageSkeleton/>;
  if (access.state === "static" || access.state === "not_installed") return <Stack className={classes.placeholder} gap={4}>
    {references.map(item => <Anchor key={item.itemId} href={item.webUrl} target="_blank" rel="noopener noreferrer" size="sm">
      {t(folder ? "{{app}} folder" : "{{app}} file", {app:providerNames[provider]})}</Anchor>)}
    {access.state === "not_installed" ? <Text size="xs" c="dimmed">{t("{{app}} is unavailable in this workspace",{app:providerNames[provider]})}</Text>
      : !references.length && <Text size="sm" c="dimmed">{providerNames[provider]}</Text>}
  </Stack>;
  if (access.state === "error" || access.state === "needs_connection") return <div className={classes.panel}><StorageState provider={provider}
    problem={{code:access.state,integrationId:access.state === "needs_connection" ? access.integrationId : undefined}}
    retry={access.state === "error" ? access.retry : undefined}/></div>;
  if (access.state !== "ready") return null;
  if (folder && !references.length) return <Text size="sm" c="dimmed">{t("Folder unavailable")}</Text>;
  const childProps = {...props, session:access.session, references, editable};
  return folder ? <FolderBlock key={access.session.key + references[0].itemId} {...childProps}/> : <FileBlock key={access.session.key} {...childProps}/>;
}

export function StorageNodeView(props: NodeViewProps) {
  const provider = props.node.attrs.provider;
  return <NodeViewWrapper className={classes.block} data-drag-handle contentEditable={false}>
    {isCloudStorageProvider(provider) && <StorageNode {...props} provider={provider}/>}
  </NodeViewWrapper>;
}
