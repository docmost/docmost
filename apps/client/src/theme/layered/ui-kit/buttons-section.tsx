import { ActionIcon, Button, CloseButton, Text } from "@mantine/core";
import type { ActionIconProps, ButtonProps, MantineColor } from "@mantine/core";
import { IconDots, IconPlus } from "@tabler/icons-react";
import { KitGroup, KitMatrix, KitSection, type KitColumn } from "./kit-primitives";

const INTERACTIVE_STATES: KitColumn[] = [
  { label: "Default" },
  { label: "Hover", force: "hover" },
  { label: "Focus", force: "focus" },
  { label: "Disabled" },
  { label: "Loading" },
];

interface VariantRow<V> {
  key: string;
  variant: V;
  color?: MantineColor;
  // Who uses it today, from the inventory.
  note?: string;
}

const variantLabel = ({ variant, color, note }: VariantRow<unknown>) => (
  <>
    <Text size="sm" ff="monospace">
      {String(variant)}
      {color ? `, ${color}` : ""}
    </Text>
    {note && (
      <Text size="xs" c="dimmed">
        {note}
      </Text>
    )}
  </>
);

const BUTTON_ROWS: (VariantRow<ButtonProps["variant"]> & { text: string })[] = [
  { key: "filled", variant: "filled", note: "Primary", text: "Save" },
  { key: "filled-red", variant: "filled", color: "red", note: "Filled, other colors", text: "Delete" },
  { key: "default", variant: "default", note: "Secondary", text: "Cancel" },
  { key: "subtle", variant: "subtle", note: "Ghost", text: "Add filter" },
  { key: "subtle-gray", variant: "subtle", color: "gray", note: "Ghost, common in rows", text: "Show more" },
  { key: "subtle-red", variant: "subtle", color: "red", note: "Destructive ghost", text: "Remove" },
  { key: "light", variant: "light", note: "Banners, integrations", text: "Connect" },
  { key: "outline", variant: "outline", note: "Sessions list", text: "Sign out" },
  { key: "transparent", variant: "transparent", note: "ActionIcon only today", text: "Learn more" },
  { key: "white", variant: "white", note: "Not used today", text: "Upgrade" },
  { key: "gradient", variant: "gradient", note: "Not used today", text: "Try it" },
];

const SIZE_ROWS = BUTTON_ROWS.filter(({ key }) => ["filled", "default", "subtle"].includes(key));

const BUTTON_SIZES: { label: string; size: ButtonProps["size"] }[] = [
  { label: "xs", size: "xs" },
  { label: "sm (default)", size: "sm" },
  { label: "compact-sm", size: "compact-sm" },
  { label: "compact-xs", size: "compact-xs" },
  { label: "md", size: "md" },
];

const ACTION_ICON_ROWS: VariantRow<ActionIconProps["variant"]>[] = [
  { key: "subtle-gray", variant: "subtle", color: "gray", note: "Most icon buttons" },
  { key: "subtle-dark", variant: "subtle", color: "dark", note: "Toolbars, headers" },
  { key: "subtle-red", variant: "subtle", color: "red", note: "Destructive" },
  { key: "default", variant: "default" },
  { key: "filled", variant: "filled" },
  { key: "light", variant: "light" },
  { key: "transparent", variant: "transparent", color: "gray" },
];

const ACTION_ICON_SIZES: { label: string; size: ActionIconProps["size"] }[] = [
  { label: "xs", size: "xs" },
  { label: "sm", size: "sm" },
  { label: "md (default)", size: "md" },
  { label: "lg", size: "lg" },
];

const icon = <IconDots size={16} aria-hidden />;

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
                <Button {...props} leftSection={<IconPlus size={16} aria-hidden />}>
                  {row.text}
                </Button>,
              ],
            };
          })}
        />
      </KitGroup>

      <KitGroup title="Button sizes" description="Sizes the app uses, most often xs and compact-sm.">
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

      <KitGroup title="ActionIcon" description="Default size (md) with a 16px icon. Every instance has an aria-label.">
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
          columns={ACTION_ICON_SIZES.map(({ label }) => ({ label }))}
          rows={ACTION_ICON_ROWS.slice(0, 2).map((row) => ({
            key: row.key,
            label: variantLabel(row),
            cells: ACTION_ICON_SIZES.map(({ size }) => (
              <ActionIcon variant={row.variant} color={row.color} size={size} aria-label="More actions">
                {icon}
              </ActionIcon>
            )),
          }))}
        />
      </KitGroup>

      <KitGroup title="CloseButton">
        <KitMatrix
          label="CloseButton by state"
          rowHeader="Size"
          columns={INTERACTIVE_STATES.filter(({ label }) => label !== "Loading")}
          rows={[
            { key: "sm", label: "sm", size: "sm" },
            { key: "md", label: "md (default)", size: "md" },
          ].map(({ key, label, size }) => ({
            key,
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
