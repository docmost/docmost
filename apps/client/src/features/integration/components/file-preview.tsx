import { ActionIcon, Anchor, Modal, Tooltip } from "@mantine/core";
import { IconExternalLink, IconMaximize } from "@tabler/icons-react";
import type { ReactNode, Ref } from "react";
import { useTranslation } from "react-i18next";
import { fileTypeIcon } from "@/features/integration/utils/file-type-icon";
import classes from "./file-preview.module.css";

type FileLinkProps = { href: string; name: string; app: string };

export function OpenInApp({ href, name, app }: FileLinkProps) {
  const { t } = useTranslation();
  if (!href) return null;
  return (
    <Tooltip label={t("Open in {{app}}", { app })} withArrow>
      <ActionIcon
        component="a"
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        variant="subtle"
        color="gray"
        aria-label={t("Open {{name}} in {{app}}", { name, app })}
      >
        <IconExternalLink size={16} />
      </ActionIcon>
    </Tooltip>
  );
}

type FilePreviewProps = FileLinkProps & {
  mimeType?: string;
  children: ReactNode;
  actions?: ReactNode;
  frameRef?: Ref<HTMLDivElement>;
  closeRef?: Ref<HTMLButtonElement>;
  onClose?: () => void;
  fullScreen?: boolean;
  onExpand?: () => void;
  expandLabel?: string;
};

export function FilePreview({
  name,
  href,
  app,
  mimeType,
  children,
  actions,
  frameRef,
  closeRef,
  onClose,
  fullScreen,
  onExpand,
  expandLabel,
}: FilePreviewProps) {
  const { t } = useTranslation();
  const title = (
    <>
      {fileTypeIcon({ name, mimeType, size: 20 })}
      {href ? (
        <Anchor href={href} target="_blank" rel="noopener noreferrer" inherit className={classes.fileName}>
          {name}
        </Anchor>
      ) : (
        <span className={classes.fileName}>{name}</span>
      )}
    </>
  );
  const tools = (
    <>
      {actions}
      <OpenInApp href={href} name={name} app={app} />
    </>
  );
  const preview = <div className={classes.preview}>{children}</div>;

  if (onClose) {
    return (
      <Modal.Root
        opened
        centered
        onClose={onClose}
        fullScreen={fullScreen}
        size="90vw"
        yOffset="5dvh"
        xOffset="5vw"
        classNames={{ content: classes.modalContent, body: classes.modalBody }}
      >
        <Modal.Overlay />
        <Modal.Content>
          <Modal.Header>
            <Modal.Title className={classes.modalTitle}>{title}</Modal.Title>
            {tools}
            <Modal.CloseButton
              ref={closeRef}
              aria-label={t("Close preview of {{name}}", { name })}
              data-autofocus
            />
          </Modal.Header>
          <Modal.Body>{preview}</Modal.Body>
        </Modal.Content>
      </Modal.Root>
    );
  }

  const expand = expandLabel ?? t("Expand preview");
  return (
    <div className={classes.frame} ref={frameRef}>
      <div className={classes.header}>
        {title}
        {tools}
        {onExpand && (
          <Tooltip label={expand} withArrow>
            <ActionIcon variant="subtle" color="gray" onClick={onExpand} aria-label={expand}>
              <IconMaximize size={16} />
            </ActionIcon>
          </Tooltip>
        )}
      </div>
      {preview}
    </div>
  );
}
