import { Checkbox, Divider, Switch, Text } from "@mantine/core";
import type { MantineSize } from "@mantine/core";
import {
  ResponsiveSettingsContent,
  ResponsiveSettingsControl,
  ResponsiveSettingsRow,
} from "@/components/ui/responsive-settings-row";
import { KitGroup, KitMatrix, KitSection } from "./kit-primitives";
import { FORCE_FOCUS_INPUT } from "./kit-utils";
import classes from "./ui-kit.module.css";

// Sizes the app uses; Checkbox and Switch default to sm, most call sites pass xs.
const SIZES: { size: MantineSize; label: string }[] = [
  { size: "sm", label: "sm (default)" },
  { size: "xs", label: "xs" },
];

const CHECKBOX_STATES = [
  "Unchecked",
  "Checked",
  "Indeterminate",
  "Focus",
  "Disabled",
  "Disabled, checked",
  "Error",
  "Description",
];

const checkboxCells = (size: MantineSize) => [
  <Checkbox size={size} label="Email me" />,
  <Checkbox size={size} label="Email me" defaultChecked />,
  <Checkbox size={size} label="Select all" indeterminate />,
  <Checkbox size={size} label="Email me" attributes={FORCE_FOCUS_INPUT} />,
  <Checkbox size={size} label="Email me" disabled />,
  <Checkbox size={size} label="Email me" disabled defaultChecked />,
  <Checkbox size={size} label="Accept the terms" error="Required to continue" />,
  <Checkbox size={size} label="Email me" description="A daily summary of page changes" />,
];

const SWITCH_STATES = ["Off", "On", "Focus", "Disabled", "Disabled, on", "Error", "Label and description"];

const switchCells = (size: MantineSize) => [
  <Switch size={size} label="Full page width" />,
  <Switch size={size} label="Full page width" defaultChecked />,
  <Switch size={size} label="Full page width" attributes={FORCE_FOCUS_INPUT} />,
  <Switch size={size} label="Full page width" disabled />,
  <Switch size={size} label="Full page width" disabled defaultChecked />,
  <Switch size={size} label="Enforce SSO" error="Connect a provider first" />,
  <Switch size={size} label="Full page width" description="Pages use the whole window" defaultChecked />,
];

const SETTINGS = [
  { title: "Full page width", description: "Choose your preferred page width.", checked: true },
  { title: "Spell check", description: "Underline misspelled words while you type.", checked: false },
];

export function TogglesSection() {
  return (
    <KitSection id="toggles" title="Checkbox and switch" step="Rollout step 7">
      <KitGroup title="Checkbox" description="No hover style today. Focus is forced on the input.">
        <KitMatrix
          label="Checkbox by state"
          rowHeader="Size"
          columns={CHECKBOX_STATES.map((label) => ({ label }))}
          rows={SIZES.map(({ size, label }) => ({ key: size, label, cells: checkboxCells(size) }))}
        />
      </KitGroup>

      <KitGroup title="Switch">
        <KitMatrix
          label="Switch by state"
          rowHeader="Size"
          columns={SWITCH_STATES.map((label) => ({ label }))}
          rows={SIZES.map(({ size, label }) => ({ key: size, label, cells: switchCells(size) }))}
        />
      </KitGroup>

      <KitGroup
        title="Settings row"
        description="Today's pattern: ResponsiveSettingsRow with text on the left and a switch on the right."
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
