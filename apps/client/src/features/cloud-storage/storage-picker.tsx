import { useState } from "react";
import { Button, Group, Modal, Pill, Select, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { getIntegrationIcon } from "@/features/integration/components/integration-icons";
import type { StorageSession } from "./storage-access";
import { StorageBrowser } from "./storage-browser";
import type { StorageInsertMode } from "./storage-editor";
import { providerNames, type StorageItem } from "./storage-service";
import classes from "./storage.module.css";

export function StoragePicker({ session, onClose, onInsert }: {
  session: StorageSession; onClose: () => void; onInsert: (items: StorageItem[], mode: StorageInsertMode) => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<StorageInsertMode>("embed");
  const [selected, setSelected] = useState<StorageItem[]>([]);
  const toggle = (item: StorageItem) => setSelected(items => {
    const exists = (other: StorageItem) => other.kind === item.kind && other.itemId === item.itemId;
    if (items.some(exists)) return items.filter(other => !exists(other));
    return items.length < 100 ? [...items, item] : items;
  });
  return <Modal opened centered onClose={onClose} closeButtonProps={{"aria-label":t("Close")}} size="lg" padding="md" classNames={{body:classes.pickerBody}}
    title={<Group gap="xs">{getIntegrationIcon(session.provider, 24)}<Text fw={600}>{t("Choose from {{app}}", {app:providerNames[session.provider]})}</Text></Group>}>
    <div className={classes.pickerScroll}><StorageBrowser session={session} view="list" onFile={toggle} choice={{ selected, toggle }}/></div>
    {!!selected.length && <div className={classes.selected}>
      {selected.map(item => <Pill key={item.kind + item.itemId} withRemoveButton onRemove={() => toggle(item)}
        removeButtonProps={{"aria-label":t("Remove {{name}}", {name:item.name})}}>{item.name}</Pill>)}
    </div>}
    <div className={classes.footer}>
      <Select w={120} size="xs" aria-label={t("Insert as")} value={mode} allowDeselect={false}
        data={[{value:"embed", label:t("Embed")},{value:"mention",label:t("Mention")}]}
        onChange={value => setMode(value === "mention" ? "mention" : "embed")}/>
      <Group gap="xs">
        <Text size="xs" c="dimmed" aria-live="polite">{selected.length === 100 ? t("100-item limit reached") : t("{{count}} selected", {count:selected.length})}</Text>
        <Button size="xs" color="dark" disabled={!selected.length} onClick={() => onInsert(selected,mode)}>{t("Insert")}</Button>
      </Group>
    </div>
  </Modal>;
}
