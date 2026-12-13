import { Button, Group, Modal, Pill, SegmentedControl, Text } from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { FileInsertMode } from "../types/integration.types";
import { ModalFooter } from "@/components/ui/modal-footer";
import classes from "./file-picker.module.css";

type FilePickerDialogProps = {
  opened: boolean;
  title: string;
  icon: ReactNode;
  children: ReactNode;
  selected: { key: string; name: string; remove: () => void }[];
  mode: FileInsertMode;
  onModeChange: (mode: FileInsertMode) => void;
  limitMessage?: string;
  onClose: () => void;
  onInsert: () => void;
};

export function FilePickerDialog({
  opened,
  title,
  icon,
  children,
  selected,
  mode,
  onModeChange,
  limitMessage,
  onClose,
  onInsert,
}: FilePickerDialogProps) {
  const { t } = useTranslation();
  const isMobile = useMediaQuery("(max-width: 48em)");
  return (
    <Modal
      opened={opened}
      centered
      size="lg"
      fullScreen={isMobile}
      onClose={onClose}
      closeButtonProps={{ "aria-label": t("Close") }}
      classNames={{ content: classes.content, body: classes.body }}
      title={
        <Group component="span" gap="xs" wrap="nowrap">
          {icon}
          {title}
        </Group>
      }
    >
      {children}
      {selected.length > 0 && (
        <Pill.Group className={classes.selected}>
          {selected.map(({ key, name, remove }) => (
            <Pill
              key={key}
              title={name}
              withRemoveButton
              onRemove={remove}
              removeButtonProps={{
                "aria-hidden": false,
                "aria-label": t("Remove {{name}}", { name }),
                tabIndex: 0,
              }}
            >
              {name}
            </Pill>
          ))}
        </Pill.Group>
      )}
      <ModalFooter
        leftSection={
          <SegmentedControl<FileInsertMode>
            size="xs"
            aria-label={t("Insert as")}
            value={mode}
            onChange={onModeChange}
            data={[
              { value: "embed", label: t("Embed") },
              { value: "mention", label: t("Mention") },
            ]}
          />
        }
      >
        <Text size="xs" c="dimmed" aria-live="polite">
          {limitMessage ?? t("{{count}} selected", { count: selected.length })}
        </Text>
        <Group gap="xs" wrap="nowrap">
          <Button variant="default" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button disabled={selected.length === 0} onClick={onInsert}>
            {t("Insert")}
          </Button>
        </Group>
      </ModalFooter>
    </Modal>
  );
}
