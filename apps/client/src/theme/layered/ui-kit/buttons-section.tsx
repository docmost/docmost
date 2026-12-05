import { ActionIcon, Button, CloseButton, Text } from "@mantine/core";
import type { ButtonProps, MantineColor, MantineSize } from "@mantine/core";
import { IconDots, IconPlus } from "@tabler/icons-react";
import { lyIcon } from "../tokens";
import { KitGroup, KitMatrix, KitSection, type KitColumn } from "./kit-primitives";

const INTERACTIVE_STATES: KitColumn[] = [
  { label: "Default" },
  { label: "Hover", force: "hover" },
  { label: "Focus", force: "focus" },
  { label: "Disabled" },
  { label: "Loading" },
];

interface VariantRow {
  key: string;
  variant: string;
  color?: MantineColor;
  // The Layered role, or what stays Mantine's.
  note: string;
}

const variantLabel = ({ variant, color, note }: VariantRow) => (
  <>
    <Text size="sm" ff="monospace">
      {variant}
      {color ? `, ${color}` : ""}
    </Text>
    <Text size="xs" c="dimmed">
      {note}
    </Text>
  </>
);

const BUTTON_ROWS: (VariantRow & { text: string })[] = [
  { key: "filled", variant: "filled", note: "Primary", text: "Save" },
  { key: "filled-red", variant: "filled", color: "red", note: "Filled, other colors: Mantine's colors", text: "Delete" },
  { key: "default", variant: "default", note: "Secondary", text: "Cancel" },
  { key: "subtle-gray", variant: "subtle", color: "gray", note: "Ghost, neutral (gray or dark)", text: "Show more" },
  { key: "subtle", variant: "subtle", note: "Ghost, accent: add actions", text: "Add filter" },
  { key: "subtle-red", variant: "subtle", color: "red", note: "Destructive ghost", text: "Remove" },
  { key: "light", variant: "light", note: "Mantine's colors", text: "Connect" },
  { key: "outline", variant: "outline", note: "Mantine's colors", text: "Sign out" },
];

const SIZE_ROWS = BUTTON_ROWS.filter(({ key }) => ["filled", "default", "subtle-gray"].includes(key));

const BUTTON_SIZES: { label: string; size: ButtonProps["size"] }[] = [
  { label: "xs: 32px, 13px", size: "xs" },
  { label: "sm (default): 36px, 14px", size: "sm" },
  { label: "compact-sm: Mantine's 26px", size: "compact-sm" },
];

const ACTION_ICON_ROWS: VariantRow[] = [
  { key: "subtle-gray", variant: "subtle", color: "gray", note: "Neutral (gray or dark): tertiary icon" },
  { key: "subtle", variant: "subtle", note: "Primary color: tertiary icon" },
  { key: "subtle-red", variant: "subtle", color: "red", note: "Destructive" },
  { key: "default", variant: "default", note: "Secondary: tertiary icon" },
  { key: "filled", variant: "filled", note: "Primary" },
];

// Shared by ActionIcon and CloseButton; only the default size is Layered.
const ICON_BUTTON_SIZES: { label: string; size?: MantineSize }[] = [
  { label: "Default: 32px" },
  { label: "sm: Mantine's 22px", size: "sm" },
  { label: "lg: Mantine's 34px", size: "lg" },
];

const icon = <IconDots size={lyIcon.size} aria-hidden />;

export function ButtonsSection() {
  return (
    <KitSection id="buttons" title="Buttons" step="Rollout step 3">
      <KitGroup title="Button variants" description="Default size (sm). The last column adds a 16px left icon.">
        <KitMatrix
          label="Button variants by state"
          rowHeader="Variant"
          columns={[...INTERACTIVE_STATES, { label: "Left icon" }]}
          rows={BUTTON_ROWS.map((row) => {
            const props = { variant: row.variant, color: row.color };
            return {
              key: row.key,
              label: variantLabel(row),
              cells: [
                <Button {...props}>{row.text}</Button>,
                <Button {...props}>{row.text}</Button>,
                <Button {...props}>{row.text}</Button>,
                <Button {...props} disabled>
                  {row.text}
                </Button>,
                <Button {...props} loading>
                  {row.text}
                </Button>,
                <Button {...props} leftSection={<IconPlus size={lyIcon.size} aria-hidden />}>
                  {row.text}
                </Button>,
              ],
            };
          })}
        />
      </KitGroup>

      <KitGroup title="Button sizes" description="xs for toolbars, sm for forms; other sizes keep Mantine's dimensions.">
        <KitMatrix
          label="Button sizes"
          rowHeader="Variant"
          columns={BUTTON_SIZES.map(({ label }) => ({ label }))}
          rows={SIZE_ROWS.map((row) => ({
            key: row.key,
            label: variantLabel(row),
            cells: BUTTON_SIZES.map(({ size }) => (
              <Button variant={row.variant} color={row.color} size={size}>
                {row.text}
              </Button>
            )),
          }))}
        />
      </KitGroup>

      <KitGroup title="ActionIcon" description="16px icon. Every instance has an aria-label.">
        <KitMatrix
          label="ActionIcon variants by state"
          rowHeader="Variant"
          columns={INTERACTIVE_STATES}
          rows={ACTION_ICON_ROWS.map((row) => {
            const props = { variant: row.variant, color: row.color, "aria-label": "More actions" };
            return {
              key: row.key,
              label: variantLabel(row),
              cells: [
                <ActionIcon {...props}>{icon}</ActionIcon>,
                <ActionIcon {...props}>{icon}</ActionIcon>,
                <ActionIcon {...props}>{icon}</ActionIcon>,
                <ActionIcon {...props} disabled>
                  {icon}
                </ActionIcon>,
                <ActionIcon {...props} loading>
                  {icon}
                </ActionIcon>,
              ],
            };
          })}
        />
        <KitMatrix
          label="ActionIcon sizes"
          rowHeader="Variant"
          columns={ICON_BUTTON_SIZES.map(({ label }) => ({ label }))}
          rows={ACTION_ICON_ROWS.map((row) => ({
            key: row.key,
            label: variantLabel(row),
            cells: ICON_BUTTON_SIZES.map(({ size }) => (
              <ActionIcon variant={row.variant} color={row.color} size={size} aria-label="More actions">
                {icon}
              </ActionIcon>
            )),
          }))}
        />
      </KitGroup>

      <KitGroup title="CloseButton" description="Subtle, the default variant. The default size has a 16px icon.">
        <KitMatrix
          label="CloseButton sizes by state"
          rowHeader="Size"
          columns={INTERACTIVE_STATES.filter(({ label }) => label !== "Loading")}
          rows={ICON_BUTTON_SIZES.map(({ label, size }) => ({
            key: label,
            label,
            cells: [
              <CloseButton size={size} aria-label="Close" />,
              <CloseButton size={size} aria-label="Close" />,
              <CloseButton size={size} aria-label="Close" />,
              <CloseButton size={size} aria-label="Close" disabled />,
            ],
          }))}
        />
      </KitGroup>
    </KitSection>
  );
}
