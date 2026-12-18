import {
  IconFile,
  IconFileSpreadsheet,
  IconFileText,
  IconFileTypePdf,
  IconFolder,
  IconList,
  IconPhoto,
  IconPresentation,
  IconVideo,
  IconWorld,
} from "@tabler/icons-react";
import type { ReactNode } from "react";

type Props = {
  name?: string;
  mimeType?: string;
  kind?: "file" | "folder" | "list" | "site";
  size?: number;
};

export function fileTypeIcon({ name, mimeType, kind = "file", size = 18 }: Props): ReactNode {
  if (kind === "folder") return <IconFolder size={size} stroke={1.5} />;
  if (kind === "list") return <IconList size={size} stroke={1.5} />;
  if (kind === "site") return <IconWorld size={size} stroke={1.5} />;
  const extension = name?.split(".").pop()?.toLowerCase() ?? "";
  if (["doc", "docx", "txt", "md", "one"].includes(extension)) {
    return <IconFileText size={size} stroke={1.5} color="light-dark(#2b579a, var(--mantine-color-blue-4))" />;
  }
  if (["xls", "xlsx", "csv"].includes(extension)) {
    return (
      <IconFileSpreadsheet
        size={size}
        stroke={1.5}
        color="light-dark(#217346, var(--mantine-color-green-4))"
      />
    );
  }
  if (["ppt", "pptx"].includes(extension)) {
    return (
      <IconPresentation size={size} stroke={1.5} color="light-dark(#d24726, var(--mantine-color-orange-4))" />
    );
  }
  if (extension === "pdf")
    return (
      <IconFileTypePdf size={size} stroke={1.5} color="light-dark(#c8102e, var(--mantine-color-red-4))" />
    );
  if (mimeType?.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "svg"].includes(extension)) {
    return <IconPhoto size={size} stroke={1.5} />;
  }
  if (mimeType?.startsWith("video/") || ["mp4", "mov"].includes(extension)) {
    return <IconVideo size={size} stroke={1.5} />;
  }
  return <IconFile size={size} stroke={1.5} />;
}
