import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FilePickerDialog } from "@/features/integration/components/file-picker-dialog";
import { getIntegrationIcon } from "@/features/integration/components/integration-icons";
import type { FileInsertMode } from "@/features/integration/types/integration.types";
import type { StorageSession } from "./storage-access";
import { StorageBrowser } from "./storage-browser";
import { STORAGE_SELECTION_LIMIT } from "@docmost/editor-ext";
import { providerNames, storageItemKey, type StorageItem } from "./storage-service";

type StoragePickerProps = {
  session: StorageSession;
  onClose: () => void;
  onInsert: (items: StorageItem[], mode: FileInsertMode) => void;
};

export function StoragePicker({ session, onClose, onInsert }: StoragePickerProps) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<FileInsertMode>("embed");
  const [selected, setSelected] = useState<StorageItem[]>([]);
  const toggle = (item: StorageItem) => {
    setSelected((items) => {
      const key = storageItemKey(item);
      const remaining = items.filter((other) => storageItemKey(other) !== key);
      if (remaining.length !== items.length) return remaining;
      return items.length < STORAGE_SELECTION_LIMIT ? [...items, item] : items;
    });
  };

  return (
    <FilePickerDialog
      opened
      title={t("Choose from {{app}}", { app: providerNames[session.provider] })}
      icon={getIntegrationIcon(session.provider, 24)}
      selected={selected.map((item) => ({
        key: storageItemKey(item),
        name: item.name,
        remove: () => toggle(item),
      }))}
      mode={mode}
      onModeChange={setMode}
      limitMessage={selected.length === STORAGE_SELECTION_LIMIT ? t("100-item limit reached") : undefined}
      onClose={onClose}
      onInsert={() => onInsert(selected, mode)}
    >
      <StorageBrowser session={session} view="list" onFile={toggle} choice={{ selected, toggle }} />
    </FilePickerDialog>
  );
}
