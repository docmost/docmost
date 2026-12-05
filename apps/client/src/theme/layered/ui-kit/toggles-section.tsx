import { Checkbox, Divider, Select, Switch, Text } from "@mantine/core";
import type { MantineSize } from "@mantine/core";
import {
  ResponsiveSettingsContent,
  ResponsiveSettingsControl,
  ResponsiveSettingsRow,
} from "@/components/ui/responsive-settings-row";
import { SettingsRow } from "@/components/ui/settings-row";
import { KitGroup, KitMatrix, KitSection, StateGrid } from "./kit-primitives";
import type { KitCell, KitColumn } from "./kit-primitives";
import { FORCE_FOCUS_INPUT, noop } from "./kit-utils";
import classes from "./ui-kit.module.css";

// Sizes the app uses. Unsized renders like sm; xs keeps its 12px label.
const SIZES: { size: MantineSize; label: string }[] = [
  { size: "sm", label: "sm (default)" },
  { size: "xs", label: "xs" },
];

const CHECKBOX_STATES: KitColumn[] = [
  { label: "Unchecked" },
  { label: "Checked" },
  { label: "Indeterminate" },
  { label: "Hover", force: "hover" },
  { label: "Focus" },
  { label: "Disabled" },
  { label: "Disabled, checked" },
  { label: "Error" },
  { label: "Description" },
];

const checkboxCells = (size: MantineSize) => [
  <Checkbox size={size} label="Email me" />,
  <Checkbox size={size} label="Email me" defaultChecked />,
  <Checkbox size={size} label="Select all" indeterminate />,
  <Checkbox size={size} label="Email me" />,
  <Checkbox size={size} label="Email me" attributes={FORCE_FOCUS_INPUT} />,
  <Checkbox size={size} label="Email me" disabled />,
  <Checkbox size={size} label="Email me" disabled defaultChecked />,
  <Checkbox size={size} label="Accept the terms" error="Required to continue" />,
  <Checkbox size={size} label="Email me" description="A daily summary of page changes" />,
];

const SWITCH_STATES: KitColumn[] = [
  { label: "Off" },
  { label: "On" },
  { label: "Focus" },
  { label: "Disabled" },
  { label: "Disabled, on" },
  { label: "Error" },
  { label: "Label and description" },
  { label: "No label" },
];

const switchCells = (size: MantineSize) => [
  <Switch size={size} label="Full page width" />,
  <Switch size={size} label="Full page width" defaultChecked />,
  <Switch size={size} label="Full page width" attributes={FORCE_FOCUS_INPUT} />,
  <Switch size={size} label="Full page width" disabled />,
  <Switch size={size} label="Full page width" disabled defaultChecked />,
  <Switch size={size} label="Enforce SSO" error="Connect a provider first" />,
  <Switch size={size} label="Full page width" description="Pages use the whole window" defaultChecked />,
  <Switch size={size} aria-label={`Full page width (${size}, no label)`} defaultChecked />,
];

// The date property's Include time row, as in the property popover.
function IncludeTimeRow({ on }: { on: boolean }) {
  return (
    <SettingsRow
      label="Include time"
      description="Applies to every date in this property"
      checked={on}
      onChange={noop}
    >
      {on && <Select size="xs" label="Time format" data={["12-hour", "24-hour"]} defaultValue="12-hour" />}
    </SettingsRow>
  );
}

const SETTINGS_ROW_CELLS: KitCell[] = [
  {
    label: "Plain",
    node: (
      <SettingsRow label="Full page width" description="Choose your preferred page width." checked onChange={noop} />
    ),
  },
  { label: "Label only", node: <SettingsRow label="Allow multiple people" checked={false} onChange={noop} /> },
  { label: "Dependent field, on", node: <IncludeTimeRow on /> },
  { label: "Same row, off", node: <IncludeTimeRow on={false} /> },
  { label: "Disabled", node: <SettingsRow label="Checked by default" checked disabled onChange={noop} /> },
].map(({ label, node }) => ({ label, node: <div className={classes.settingsRowSample}>{node}</div> }));

const SETTINGS = [
  { title: "Full page width", description: "Choose your preferred page width.", checked: true },
  { title: "Spell check", description: "Underline misspelled words while you type.", checked: false },
];

export function TogglesSection() {
  return (
    <KitSection id="toggles" title="Checkbox and switch" step="Rollout step 7">
      <KitGroup
        title="Checkbox (for review)"
        description="Derived from the tokens, not designed yet: built and flagged for review. A 16px box with a 10px gap to the label at sm and xs; md and up keep Mantine's sizes. Hover has no style, as the brief gives none. Focus is forced on the input."
      >
        <KitMatrix
          label="Checkbox by state"
          rowHeader="Size"
          columns={CHECKBOX_STATES}
          rows={SIZES.map(({ size, label }) => ({ key: size, label, cells: checkboxCells(size) }))}
        />
      </KitGroup>

      <KitGroup
        title="Switch"
        description="A 34×20 track and a 16px thumb with no dot at sm and xs; md and up keep Mantine's sizes. Focus is forced on the input."
      >
        <KitMatrix
          label="Switch by state"
          rowHeader="Size"
          columns={SWITCH_STATES}
          rows={SIZES.map(({ size, label }) => ({ key: size, label, cells: switchCells(size) }))}
        />
      </KitGroup>

      <KitGroup
        title="SettingsRow"
        description="Label and one-line description on the left, the switch on the right. Fields the switch controls sit in a card below a divider, passed only while the switch is on. Shown at the property popover's content width."
      >
        <StateGrid cells={SETTINGS_ROW_CELLS} />
      </KitGroup>

      <KitGroup
        title="Settings page rows (unchanged)"
        description="ResponsiveSettingsRow, today's settings page pattern; the switch picks up the new look. A follow-up candidate for SettingsRow."
      >
        <div className={classes.settingsDemo}>
          {SETTINGS.map(({ title, description, checked }, index) => (
            <div key={title}>
              {index > 0 && <Divider my="md" />}
              <ResponsiveSettingsRow>
                <ResponsiveSettingsContent>
                  <Text size="md">{title}</Text>
                  <Text size="sm" c="dimmed">
                    {description}
                  </Text>
                </ResponsiveSettingsContent>
                <ResponsiveSettingsControl>
                  <Switch defaultChecked={checked} aria-label={`Toggle ${title.toLowerCase()}`} />
                </ResponsiveSettingsControl>
              </ResponsiveSettingsRow>
            </div>
          ))}
        </div>
      </KitGroup>
    </KitSection>
  );
}
