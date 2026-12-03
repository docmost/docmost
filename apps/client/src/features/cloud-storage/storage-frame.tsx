import { useState } from "react";
import { ActionIcon, Button, Loader, Modal, Stack, Text } from "@mantine/core";
import { useIntersection } from "@mantine/hooks";
import { useQuery } from "@tanstack/react-query";
import { IconExternalLink, IconMaximize } from "@tabler/icons-react";
import { sanitizeCloudStorageUrl } from "@docmost/editor-ext";
import { useTranslation } from "react-i18next";
import { fileTypeIcon } from "@/features/microsoft/utils/file-type-icon";
import { isPreviewInView, PREVIEW_VISIBILITY_THRESHOLDS } from "@/features/microsoft/utils/preview-visibility";
import { providerNames, storageApi, storageProblem, type StorageItem } from "./storage-service";
import type { StorageSession } from "./storage-access";
import { useStoragePreview } from "./storage-preview";
import { PdfDocumentPreview } from "@/features/attachments/components/pdf-document-preview";
import { StorageState } from "./storage-state";
import classes from "./storage.module.css";

export function useStorageItem(session: StorageSession, itemId: string, kind: StorageItem["kind"]) {
  return useQuery({
    queryKey: ["cloud-storage", session.key, "item", kind, itemId],
    queryFn: ({signal}) => storageApi.item(session.provider, itemId, kind, signal),
    retry: false, gcTime: 0,
  });
}

export function StorageFrame({ session, itemId, modal, onExpand, paused = false }: {
  session: StorageSession; itemId: string; modal?: boolean; onExpand?: () => void; paused?: boolean;
}) {
  const { t } = useTranslation();
  const { ref, entry } = useIntersection<HTMLDivElement>({threshold:PREVIEW_VISIBILITY_THRESHOLDS});
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const metadata = useStorageItem(session, itemId, "file");
  const visible = !paused && !failed && metadata.isSuccess && (modal || !!entry && isPreviewInView(entry));
  const preview = useStoragePreview(session.provider, itemId, !!visible, false, attempt);
  const name = metadata.isSuccess ? metadata.data.name : providerNames[session.provider];
  const href = metadata.isSuccess ? sanitizeCloudStorageUrl(metadata.data.webUrl, session.provider) : "";
  const openLabel = t("Open in {{app}}", {app:providerNames[session.provider]});
  let body;
  if (metadata.isError) body = <StorageState provider={session.provider} problem={storageProblem(metadata.error)} retry={() => void metadata.refetch()}/>;
  else if (preview.type === "error") body = <StorageState provider={session.provider} problem={preview.problem} retry={() => setAttempt(n => n+1)}/>;
  else if (failed || preview.type === "unsupported" || preview.type === "pending") body = <Stack align="center" gap="xs">
    {fileTypeIcon({...metadata.data, size:34})}<Text size="sm" c="dimmed">{preview.type === "pending" ? t("Preview is being prepared") : t("Preview not available")}</Text>
    {href && <Button size="xs" variant="default" component="a" href={href} target="_blank" rel="noopener noreferrer">{openLabel}</Button>}
    {(failed || preview.type === "pending") && <Button size="compact-xs" variant="subtle" onClick={() => {setFailed(false);setAttempt(n => n+1);}}>{t("Retry")}</Button>}
  </Stack>;
  else if (preview.type === "html") body = <iframe title={name} srcDoc={preview.srcDoc} sandbox="" referrerPolicy="no-referrer"/>;
  else if (preview.type === "image") body = <img src={preview.url} alt={name} onError={() => setFailed(true)}/>;
  else if (preview.type === "embed") body = (
    <iframe src={preview.url} title={name} sandbox="allow-scripts allow-same-origin"
      referrerPolicy="no-referrer" onError={() => setFailed(true)}/>
  );
  else if (preview.type === "pdf") {
    body = <PdfDocumentPreview file={preview.file} name={name} onError={() => setFailed(true)}/>;
  }
  else body = preview.type === "idle" && metadata.isSuccess ? fileTypeIcon({...metadata.data,size:36}) : <Loader size="sm" color="gray"/>;
  return <div className={classes.frame} ref={ref}>
    <div className={classes.header}>
      {fileTypeIcon({name: metadata.data?.name, size:18})}
      <Text className={classes.name} truncate size="sm" fw={500}>{name}</Text>
      {href && <ActionIcon component="a" href={href} target="_blank" rel="noopener noreferrer" size="sm" variant="subtle" color="gray" aria-label={openLabel} title={openLabel}><IconExternalLink size={16}/></ActionIcon>}
      {onExpand && <ActionIcon size="sm" variant="subtle" color="gray" onClick={onExpand} aria-label={t("Expand preview")} title={t("Expand preview")}><IconMaximize size={16}/></ActionIcon>}
    </div>
    <div className={classes.preview}>{body}</div>
  </div>;
}

export function StoragePreviewDialog({ session, itemId, onClose }: { session: StorageSession; itemId: string; onClose: () => void }) {
  const { t } = useTranslation();
  return <Modal opened centered onClose={onClose} closeButtonProps={{"aria-label":t("Close")}} size="90vw" yOffset="5dvh" xOffset="5vw"
    title={t("File preview")} classNames={{content:classes.modalContent,body:classes.modalBody}}>
    <StorageFrame key={itemId} session={session} itemId={itemId} modal/>
  </Modal>;
}
