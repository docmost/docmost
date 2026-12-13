import { Text, UnstyledButton } from "@mantine/core";
import type { MouseEventHandler, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { fileTypeIcon } from "@/features/integration/utils/file-type-icon";
import { formatBytes } from "@/lib/utils";
import classes from "./folder-view.module.css";

export function FileGallery({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className={classes.gallery}>
      {children}
    </div>
  );
}

type FileTileProps = {
  item: { name: string; kind: "file" | "folder"; size?: number; mimeType?: string };
  thumbnail?: ReactNode;
  href?: string;
  onClick?: MouseEventHandler<HTMLElement>;
};

export function FileTile({ item, thumbnail, href, onClick }: FileTileProps) {
  const { t } = useTranslation();
  const content = (
    <>
      <span className={classes.tileImage}>{thumbnail ?? fileTypeIcon({ ...item, size: 36 })}</span>
      <span className={classes.tileDetails}>
        <Text component="span" size="sm" fw={500} truncate>
          {item.name}
        </Text>
        <Text component="span" size="xs" c="dimmed">
          {item.kind === "folder" ? t("Folder") : item.size != null ? formatBytes(item.size) : t("File")}
        </Text>
      </span>
    </>
  );
  const props = { className: classes.tile, title: item.name, "aria-label": item.name, onClick };
  if (href) {
    return (
      <UnstyledButton component="a" href={href} target="_blank" rel="noopener noreferrer" {...props}>
        {content}
      </UnstyledButton>
    );
  }
  if (onClick) return <UnstyledButton {...props}>{content}</UnstyledButton>;
  return (
    <div className={classes.tile} title={item.name}>
      {content}
    </div>
  );
}
