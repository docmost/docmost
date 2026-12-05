import { Button, Divider, Group, Modal, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { KitGroup, KitSection, OverlayFrame } from "./kit-primitives";
import { noop } from "./kit-utils";
import classes from "./ui-kit.module.css";

// Always open and inline: no portal, focus trap, focus return, scroll lock, Escape or outside-click close.
const INLINE_MODAL = {
  opened: true,
  onClose: noop,
  withinPortal: false,
  trapFocus: false,
  returnFocus: false,
  lockScroll: false,
  closeOnEscape: false,
  closeOnClickOutside: false,
  yOffset: "var(--mantine-spacing-lg)",
  xOffset: "var(--mantine-spacing-md)",
  closeButtonProps: { "aria-label": "Close" },
} as const;

export function ModalSection() {
  return (
    <KitSection id="modals" title="Modals" step="Rollout step 8">
      <KitGroup
        title="Dialogs"
        description="Each modal renders inside its frame. Today's form dialogs put a divider under the title."
      >
        <div className={classes.frames}>
          <OverlayFrame label="Form dialog: title, fields, Cancel and primary" height={420} width={540} modal>
            <Modal {...INLINE_MODAL} title="Create group" size="md">
              <Divider size="xs" mb="xs" />
              <Stack gap="md">
                <TextInput variant="filled" label="Group name" placeholder="e.g. Developers" required />
                <Textarea variant="filled" label="Group description" placeholder="e.g. Group for developers" rows={3} />
              </Stack>
              <Group justify="flex-end" mt="md">
                <Button variant="default">Cancel</Button>
                <Button>Create</Button>
              </Group>
            </Modal>
          </OverlayFrame>

          <OverlayFrame label="Confirm dialog, as modals.openConfirmModal renders it" height={260} width={540} modal>
            <Modal {...INLINE_MODAL} title="Move this page to trash?" size="md">
              <Text size="sm">Pages in trash are permanently deleted after 30 days.</Text>
              <Group justify="flex-end" mt="md">
                <Button variant="default">Cancel</Button>
                <Button color="red">Move to trash</Button>
              </Group>
            </Modal>
          </OverlayFrame>
        </div>
      </KitGroup>
    </KitSection>
  );
}
