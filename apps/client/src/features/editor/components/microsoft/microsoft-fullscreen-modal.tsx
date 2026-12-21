import { useAtom, useSetAtom, type PrimitiveAtom } from "jotai";
import { useEffect } from "react";
import type { MicrosoftFileItem } from "@docmost/editor-ext";
import {
  microsoftFullscreenAtom,
  microsoftFullscreenHostsAtom,
  microsoftPreviewDialogAtom,
} from "@/features/microsoft/atoms/microsoft-atoms";
import { FilePreviewFrame } from "./file-preview-frame";

export function MicrosoftFullscreenModal() {
  const [fullscreenItem, setFullscreenItem] = useAtom(
    microsoftFullscreenAtom as PrimitiveAtom<MicrosoftFileItem | null>,
  );
  const [dialogItem, setDialogItem] = useAtom(
    microsoftPreviewDialogAtom as PrimitiveAtom<MicrosoftFileItem | null>,
  );
  const setHosts = useSetAtom(microsoftFullscreenHostsAtom);

  useEffect(() => {
    setHosts((n) => n + 1);
    return () => setHosts((n) => n - 1);
  }, [setHosts]);

  return (
    <>
      {dialogItem && (
        <FilePreviewFrame
          key={`preview:${dialogItem.driveId}:${dialogItem.itemId}`}
          item={dialogItem}
          fill
          onClose={() => setDialogItem(null)}
        />
      )}
      {fullscreenItem && (
        <FilePreviewFrame
          key={`fullscreen:${fullscreenItem.driveId}:${fullscreenItem.itemId}`}
          item={fullscreenItem}
          fill
          fullScreen
          onClose={() => setFullscreenItem(null)}
        />
      )}
    </>
  );
}
