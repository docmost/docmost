import type { ReactNode } from "react";
import {
  Autocomplete,
  Combobox,
  Group,
  InputBase,
  MultiSelect,
  NativeSelect,
  Select,
  TagsInput,
  Text,
  useCombobox,
} from "@mantine/core";
import type { MantineSize } from "@mantine/core";
import { IconCheck } from "@tabler/icons-react";
import { KitGroup, KitMatrix, KitSection, OverlayFrame } from "./kit-primitives";
import { FORCE_FOCUS_INPUT, INLINE_FLOATING, noop } from "./kit-utils";
import classes from "./ui-kit.module.css";

type SelectState = "placeholder" | "value" | "focus" | "disabled" | "error";

const SELECT_STATES: { state: SelectState; label: string }[] = [
  { state: "placeholder", label: "Placeholder" },
  { state: "value", label: "Value" },
  { state: "focus", label: "Focus" },
  { state: "disabled", label: "Disabled" },
  { state: "error", label: "Error" },
];

const ROLES = ["Owner", "Admin", "Member"];
const GROUPS = ["Design", "Engineering", "Marketing", "Support"];

function stateProps(state: SelectState, error: string) {
  if (state === "focus") return { attributes: FORCE_FOCUS_INPUT };
  if (state === "disabled") return { disabled: true };
  if (state === "error") return { error };
  return {};
}

const hasValue = (state: SelectState) => state !== "placeholder";

const base = (variant: "default" | "filled", size: MantineSize) => ({ variant, size, className: classes.field });

const rowLabel = (name: string, detail: string) => (
  <>
    <Text size="sm">{name}</Text>
    <Text size="xs" c="dimmed">
      {detail}
    </Text>
  </>
);

interface SelectRow {
  key: string;
  label: ReactNode;
  render: (state: SelectState) => ReactNode;
}

const selectRow = (variant: "default" | "filled", size: MantineSize): SelectRow => ({
  key: `select-${variant}-${size}`,
  label: rowLabel("Select", `${variant}, ${size}`),
  render: (state) => (
    <Select
      {...base(variant, size)}
      {...stateProps(state, "Pick a role")}
      label="Role"
      placeholder="Pick a role"
      data={ROLES}
      defaultValue={hasValue(state) ? "Member" : null}
    />
  ),
});

const multiSelectRow = (variant: "default" | "filled"): SelectRow => ({
  key: `multiselect-${variant}`,
  label: rowLabel("MultiSelect", `${variant}, sm`),
  render: (state) => (
    <MultiSelect
      {...base(variant, "sm")}
      {...stateProps(state, "Pick at least one group")}
      label="Groups"
      placeholder={hasValue(state) ? undefined : "Pick groups"}
      data={GROUPS}
      defaultValue={hasValue(state) ? ["Design", "Support"] : []}
    />
  ),
});

const tagsInputRow = (variant: "default" | "filled"): SelectRow => ({
  key: `tagsinput-${variant}`,
  label: rowLabel("TagsInput", `${variant}, sm`),
  render: (state) => (
    <TagsInput
      {...base(variant, "sm")}
      {...stateProps(state, "Enter a domain like example.com")}
      label="Allowed domains"
      placeholder={hasValue(state) ? undefined : "Type and press Enter"}
      defaultValue={hasValue(state) ? ["example.com", "example.org"] : []}
    />
  ),
});

const ROWS: SelectRow[] = [
  selectRow("default", "sm"),
  selectRow("default", "xs"),
  selectRow("filled", "sm"),
  selectRow("filled", "xs"),
  multiSelectRow("default"),
  multiSelectRow("filled"),
  {
    key: "autocomplete",
    label: rowLabel("Autocomplete", "default, sm"),
    render: (state) => (
      <Autocomplete
        {...base("default", "sm")}
        {...stateProps(state, "Pick an existing space")}
        label="Space"
        placeholder="Start typing"
        data={GROUPS}
        defaultValue={hasValue(state) ? "Engineering" : undefined}
      />
    ),
  },
  tagsInputRow("default"),
  tagsInputRow("filled"),
  {
    key: "nativeselect",
    label: rowLabel("NativeSelect", "default, sm; not used today"),
    // A native select has no placeholder.
    render: (state) =>
      hasValue(state) ? (
        <NativeSelect
          {...base("default", "sm")}
          {...stateProps(state, "Pick a format")}
          label="Export format"
          data={["Markdown", "HTML", "PDF"]}
          defaultValue="Markdown"
        />
      ) : null,
  },
];

// Combobox primitives with every option state at once. In Mantine 9, `selected`
// (data-combobox-selected) is the keyboard highlight and `active` (data-combobox-active) holds the value.
function OptionStatesDropdown() {
  const combobox = useCombobox({ opened: true });
  return (
    <Combobox store={combobox} onOptionSubmit={noop} {...INLINE_FLOATING}>
      <Combobox.Target targetType="button">
        <InputBase
          component="button"
          type="button"
          pointer
          label="Property type"
          className={classes.wideField}
          rightSection={<Combobox.Chevron />}
          rightSectionPointerEvents="none"
        >
          Status
        </InputBase>
      </Combobox.Target>
      <Combobox.Dropdown>
        <Combobox.Options>
          <Combobox.Group label="Basic">
            <Combobox.Option value="text">Text (default)</Combobox.Option>
            <Combobox.Option value="number" data-ly-force="hover">
              Number (hover)
            </Combobox.Option>
            <Combobox.Option value="date" selected>
              Date (keyboard highlight)
            </Combobox.Option>
          </Combobox.Group>
          <Combobox.Group label="Advanced">
            <Combobox.Option value="status" active aria-selected>
              <Group justify="space-between" wrap="nowrap" gap="xs">
                <span>Status (current value)</span>
                <IconCheck size={16} aria-hidden />
              </Group>
            </Combobox.Option>
            <Combobox.Option value="formula" disabled>
              Formula (disabled)
            </Combobox.Option>
          </Combobox.Group>
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}

function EmptyDropdown() {
  const combobox = useCombobox({ opened: true });
  return (
    <Combobox store={combobox} onOptionSubmit={noop} {...INLINE_FLOATING}>
      <Combobox.Target>
        <InputBase
          label="Search properties"
          className={classes.wideField}
          defaultValue="Budget"
          rightSection={<Combobox.Chevron />}
          rightSectionPointerEvents="none"
        />
      </Combobox.Target>
      <Combobox.Dropdown>
        <Combobox.Options>
          <Combobox.Empty>Nothing found</Combobox.Empty>
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}

export function SelectsSection() {
  return (
    <KitSection id="selects" title="Selects" step="Rollout step 5">
      <KitGroup title="Closed" description="Dropdowns of these open in the usual portal when clicked.">
        <KitMatrix
          label="Select-like components by state"
          rowHeader="Component"
          columns={SELECT_STATES.map(({ label }) => ({ label }))}
          rows={ROWS.map(({ key, label, render }) => ({
            key,
            label,
            cells: SELECT_STATES.map(({ state }) => render(state)),
          }))}
        />
      </KitGroup>

      <KitGroup title="Open dropdowns" description="Rendered inline and held open.">
        <div className={classes.frames}>
          <OverlayFrame label="Combobox primitives: option states and a group label" height={380} width={320}>
            <OptionStatesDropdown />
          </OverlayFrame>
          <OverlayFrame label="Combobox primitives: empty state" height={180} width={320}>
            <EmptyDropdown />
          </OverlayFrame>
          <OverlayFrame label="Select with its dropdown open (current value checked)" height={260} width={320}>
            <Select
              label="Workspace role"
              className={classes.wideField}
              data={[
                { value: "owner", label: "Owner", disabled: true },
                { value: "admin", label: "Admin" },
                { value: "member", label: "Member" },
              ]}
              defaultValue="member"
              dropdownOpened
              comboboxProps={INLINE_FLOATING}
            />
          </OverlayFrame>
        </div>
      </KitGroup>
    </KitSection>
  );
}
