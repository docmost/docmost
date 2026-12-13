import { useState } from "react";
import { Button, Group, Loader } from "@mantine/core";
import { useIntersection } from "@mantine/hooks";
import { IconClock, IconFileOff } from "@tabler/icons-react";
import { sanitizeCloudStorageUrl } from "@docmost/editor-ext";
import { useTranslation } from "react-i18next";
import { FilePreview } from "@/features/integration/components/file-preview";
import { EmptyState } from "@/components/ui/empty-state";
import { fileTypeIcon } from "@/features/integration/utils/file-type-icon";
import {
  isPreviewInView,
  PREVIEW_VISIBILITY_THRESHOLDS,
} from "@/features/integration/utils/preview-visibility";
import { providerNames, storageProblem } from "./storage-service";
import type { StorageSession } from "./storage-access";
import { useStorageItem, useStoragePreview } from "./storage-preview";
import { PdfDocumentPreview } from "@/features/attachments/components/pdf-document-preview";
import { StorageState } from "./storage-state";

export function StorageFrame({
  session,
  itemId,
  onClose,
  onExpand,
  paused = false,
}: {
  session: StorageSession;
  itemId: string;
  onClose?: () => void;
  onExpand?: () => void;
  paused?: boolean;
}) {
  const { t } = useTranslation();
  const { ref, entry } = useIntersection<HTMLDivElement>({ threshold: PREVIEW_VISIBILITY_THRESHOLDS });
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const metadata = useStorageItem(session, itemId, "file");
  const visible =
    !paused && !failed && metadata.isSuccess && (!!onClose || (!!entry && isPreviewInView(entry)));
  const preview = useStoragePreview(session.provider, itemId, visible, false, attempt);
  const name = metadata.isSuccess ? metadata.data.name : t("File preview");
  const href = metadata.isSuccess ? sanitizeCloudStorageUrl(metadata.data.webUrl, session.provider) : "";
  let body;
  if (metadata.isError)
    body = (
      <StorageState
        provider={session.provider}
        problem={storageProblem(metadata.error)}
        retry={() => void metadata.refetch()}
      />
    );
  else if (preview.type === "error")
    body = (
      <StorageState
        provider={session.provider}
        problem={preview.problem}
        retry={() => setAttempt((n) => n + 1)}
      />
    );
  else if (failed || preview.type === "unsupported" || preview.type === "pending") {
    const pending = preview.type === "pending";
    body = (
      <EmptyState
        compact
        icon={pending ? IconClock : IconFileOff}
        title={pending ? t("Preview is being prepared") : t("Preview not available")}
        action={
          <Group justify="center" gap="xs">
            {href && (
              <Button
                size="xs"
                variant="default"
                component="a"
                href={href}
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("Open in {{app}}", { app: providerNames[session.provider] })}
              </Button>
            )}
            {(failed || pending) && (
              <Button
                size="xs"
                variant="subtle"
                onClick={() => {
                  setFailed(false);
                  setAttempt((n) => n + 1);
                }}
              >
                {t("Retry")}
              </Button>
            )}
          </Group>
        }
      />
    );
  } else if (preview.type === "html")
    body = <iframe title={name} srcDoc={preview.srcDoc} sandbox="" referrerPolicy="no-referrer" />;
  else if (preview.type === "image")
    body = <img src={preview.url} alt={name} onError={() => setFailed(true)} />;
  else if (preview.type === "embed")
    body = (
      <iframe
        src={preview.url}
        title={name}
        sandbox="allow-scripts allow-same-origin"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
      />
    );
  else if (preview.type === "pdf") {
    body = <PdfDocumentPreview file={preview.file} name={name} onError={() => setFailed(true)} />;
  } else
    body =
      preview.type === "idle" && metadata.isSuccess ? (
        fileTypeIcon({ ...metadata.data, size: 36 })
      ) : (
        <Loader size="sm" />
      );

  return (
    <FilePreview
      frameRef={ref}
      name={name}
      mimeType={metadata.data?.mimeType}
      href={href}
      app={providerNames[session.provider]}
      onClose={onClose}
      onExpand={onExpand}
    >
      {body}
    </FilePreview>
  );
}
