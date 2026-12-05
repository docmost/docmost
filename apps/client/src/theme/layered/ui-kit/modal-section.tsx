import { Box, Button, Group, Modal, rem, Stack, Text, Textarea, TextInput } from "@mantine/core";
import { ModalFooter } from "@/components/ui/modal-footer";
import { ModalTitle } from "@/components/ui/modal-title";
import { layeredModalsProviderProps } from "../modals-provider";
import { KitGroup, KitSection, OverlayFrame } from "./kit-primitives";
import type { ForcedState } from "./kit-primitives";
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

const CLOSE_STATES: { label: string; force?: ForcedState }[] = [
  { label: "Close button: rest" },
  { label: "Close button: hover", force: "hover" },
  { label: "Close button: keyboard focus", force: "focus" },
];

const LONG_FORM = ["Name", "Slug", "Description", "Owner", "Default role", "Home page", "Icon", "Color"];

export function ModalSection() {
  return (
    <KitSection id="modals" title="Modals" step="Rollout step 8">
      <KitGroup
        title="Dialogs"
        description="Each modal renders inside its frame. ModalTitle adds the caption; ModalFooter holds a destructive ghost on the left, then Cancel and the primary."
      >
        <div className={classes.frames}>
          <OverlayFrame label="Form dialog: ModalTitle, fields 16px apart, ModalFooter" height={480} width={540} modal>
            <Modal {...INLINE_MODAL} title={<ModalTitle caption="Developers">Edit group</ModalTitle>} size="md">
              <Stack gap="md">
                <TextInput variant="filled" label="Group name" defaultValue="Developers" required />
                <Textarea variant="filled" label="Group description" placeholder="e.g. Group for developers" rows={3} />
              </Stack>
              <ModalFooter
                leftSection={
                  <Button variant="subtle" color="red">
                    Delete group
                  </Button>
                }
              >
                <Button variant="default">Cancel</Button>
                <Button>Save</Button>
              </ModalFooter>
            </Modal>
          </OverlayFrame>

          <OverlayFrame label="Confirm dialog, as modals.openConfirmModal renders it" height={260} width={540} modal>
            <Modal
              {...INLINE_MODAL}
              {...layeredModalsProviderProps.modalProps}
              title="Move this page to trash?"
              size="md"
            >
              <Box mb="md">
                <Text size="sm">Pages in trash are permanently deleted after 30 days.</Text>
              </Box>
              <Group mt={0} justify="flex-end">
                <Button variant="default">Cancel</Button>
                <Button color="red">Move to trash</Button>
              </Group>
            </Modal>
          </OverlayFrame>

          <OverlayFrame label="Long body: it scrolls while the header and footer stay put" height={420} width={540} modal>
            <Modal {...INLINE_MODAL} title="Space settings" size="md" styles={{ content: { maxHeight: rem(380) } }}>
              <Stack gap="md">
                {LONG_FORM.map((label) => (
                  <TextInput key={label} variant="filled" label={label} />
                ))}
              </Stack>
              <ModalFooter>
                <Button variant="default">Cancel</Button>
                <Button>Save</Button>
              </ModalFooter>
            </Modal>
          </OverlayFrame>

          <OverlayFrame label="Overlay over the page" height={300} width={540} modal>
            <Box p="lg">
              <Text fw={600} mb="xs">
                Quarterly planning
              </Text>
              <Text size="sm" mb="xs">
                Notes from the planning session, with owners and dates for each goal.
              </Text>
              <Text size="sm">Every goal links to its project page and the open questions for next week.</Text>
            </Box>
            <Modal {...INLINE_MODAL} title="Rename page" size={320} centered>
              <TextInput variant="filled" aria-label="Page title" defaultValue="Quarterly planning" />
            </Modal>
          </OverlayFrame>
        </div>
      </KitGroup>

      <KitGroup title="Close button" description="An icon button: 32px, radius 8, a 16px icon.">
        <div className={classes.frames}>
          {CLOSE_STATES.map(({ label, force }) => (
            <OverlayFrame key={label} label={label} height={150} width={340} modal>
              <Modal
                {...INLINE_MODAL}
                withOverlay={false}
                title="Rename page"
                size={300}
                attributes={force ? { close: { "data-ly-force": force } } : undefined}
              >
                <Text size="sm">Body</Text>
              </Modal>
            </OverlayFrame>
          ))}
        </div>
      </KitGroup>
    </KitSection>
  );
}
