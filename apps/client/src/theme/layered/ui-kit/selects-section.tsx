import type { ReactNode } from "react";
import {
  Autocomplete,
  Combobox,
  InputBase,
  MultiSelect,
  NativeSelect,
  Select,
  Table,
  TagsInput,
  Text,
  useCombobox,
} from "@mantine/core";
import type { InputVariant, MantineSize } from "@mantine/core";
import {
  IconCalendar,
  IconCheck,
  IconHash,
  IconLetterT,
  IconMathFunction,
  IconProgressCheck,
  IconUsers,
} from "@tabler/icons-react";
import { KitGroup, KitMatrix, KitSection, OverlayFrame } from "./kit-primitives";
import type { KitColumn } from "./kit-primitives";
import { FORCE_FOCUS_INPUT, INLINE_FLOATING, noop } from "./kit-utils";
import classes from "./ui-kit.module.css";

type SelectState = "placeholder" | "hover" | "focus" | "value" | "error" | "disabled" | "readOnly";

const SELECT_STATES: (KitColumn & { state: SelectState })[] = [
  { state: "placeholder", label: "Default" },
  { state: "hover", label: "Hover", force: "hover" },
  { state: "focus", label: "Focus" },
  { state: "value", label: "With value" },
  { state: "error", label: "Error" },
  { state: "disabled", label: "Disabled" },
  { state: "readOnly", label: "Read-only" },
];

const ROLES = ["Owner", "Admin", "Member"];
const GROUPS = ["Design", "Engineering", "Marketing", "Support"];

function stateProps(state: SelectState, error: string) {
  switch (state) {
    case "focus":
      return { attributes: FORCE_FOCUS_INPUT };
    case "error":
      return { error };
    case "disabled":
      return { disabled: true };
    case "readOnly":
      return { readOnly: true };
    default:
      return {};
  }
}

// Default and hover show the placeholder; the other states show a value.
const hasValue = (state: SelectState) => state !== "placeholder" && state !== "hover";

const base = (variant: InputVariant | "inline", size: MantineSize) => ({ variant, size, className: classes.field });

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
  // The extra "Left icon" column; rows without one show n/a.
  leftIcon?: () => ReactNode;
}

// A Select that is not searchable sets readOnly itself, so the read-only cell is searchable.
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
      searchable={state === "readOnly"}
      defaultValue={hasValue(state) ? "Member" : null}
    />
  ),
  leftIcon: () => (
    <Select
      {...base(variant, size)}
      label="Group"
      placeholder="Pick a group"
      data={GROUPS}
      leftSection={<IconUsers size={16} aria-hidden />}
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
  tagsInputRow("default"),
  tagsInputRow("filled"),
  {
    key: "autocomplete",
    label: rowLabel("Autocomplete", "default, sm"),
    render: (state) => (
      <Autocomplete
        {...base("default", "sm")}
        {...stateProps(state, "Pick an existing group")}
        label="Group"
        placeholder="Start typing"
        data={GROUPS}
        defaultValue={hasValue(state) ? "Engineering" : undefined}
      />
    ),
  },
  {
    key: "nativeselect",
    label: rowLabel("NativeSelect", "default, sm; the field only, not used today"),
    // A native select has no placeholder and no read-only state.
    render: (state) =>
      hasValue(state) && state !== "readOnly" ? (
        <NativeSelect
          {...base("default", "sm")}
          {...stateProps(state, "Pick a format")}
          label="Export format"
          data={["Markdown", "HTML", "PDF"]}
          defaultValue="Markdown"
        />
      ) : null,
  },
  {
    key: "inline",
    label: rowLabel("Select", "inline, sm (table rows)"),
    render: (state) => (
      <Select
        {...base("inline", "sm")}
        {...stateProps(state, "Pick a role")}
        aria-label="Role"
        placeholder="Pick a role"
        data={ROLES}
        searchable={state === "readOnly"}
        defaultValue={hasValue(state) ? "Member" : null}
      />
    ),
  },
];

// Combobox primitives with every option state at once. In Mantine 9, `selected`
// (data-combobox-selected) is the keyboard highlight and `active` (data-combobox-active) holds the value.
function OptionStatesDropdown() {
  const combobox = useCombobox({ opened: true });
  const option = (icon: ReactNode, label: string) => (
    <>
      {icon}
      <span className={classes.optionLabel}>{label}</span>
    </>
  );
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
            <Combobox.Option value="text" className={classes.optionRow}>
              {option(<IconLetterT size={16} aria-hidden />, "Text (default)")}
            </Combobox.Option>
            <Combobox.Option value="number" className={classes.optionRow} data-ly-force="hover">
              {option(<IconHash size={16} aria-hidden />, "Number (hover)")}
            </Combobox.Option>
            <Combobox.Option value="date" className={classes.optionRow} selected>
              {option(<IconCalendar size={16} aria-hidden />, "Date (keyboard highlight)")}
            </Combobox.Option>
          </Combobox.Group>
          <Combobox.Group label="Advanced">
            <Combobox.Option value="status" className={classes.optionRow} active aria-selected>
              {option(<IconProgressCheck size={16} aria-hidden />, "Status (current value)")}
              <IconCheck size={16} aria-hidden />
            </Combobox.Option>
            <Combobox.Option value="formula" className={classes.optionRow} disabled>
              {option(<IconMathFunction size={16} aria-hidden />, "Formula (disabled)")}
            </Combobox.Option>
          </Combobox.Group>
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}

const MEMBERS = [
  { name: "Ada Park", role: "Admin" },
  { name: "Sam Rivera", role: "Member", disabled: true },
  { name: "Noor Haddad", role: "Member", opened: true },
];

function InlineSelectTable() {
  return (
    <Table verticalSpacing="xs">
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Member</Table.Th>
          <Table.Th>Role</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {MEMBERS.map(({ name, role, disabled, opened }) => (
          <Table.Tr key={name}>
            <Table.Td>
              <Text size="sm">{name}</Text>
            </Table.Td>
            <Table.Td>
              <Select
                variant="inline"
                size="sm"
                w={140}
                aria-label={`Role for ${name}`}
                data={ROLES}
                defaultValue={role}
                allowDeselect={false}
                disabled={disabled}
                dropdownOpened={opened}
                comboboxProps={INLINE_FLOATING}
              />
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

const GROUPED_ROLES = [
  {
    group: "Workspace",
    items: [
      { value: "owner", label: "Owner", disabled: true },
      { value: "admin", label: "Admin" },
      { value: "member", label: "Member" },
    ],
  },
  { group: "Guests", items: [{ value: "viewer", label: "Viewer" }] },
];

export function SelectsSection() {
  return (
    <KitSection id="selects" title="Selects" step="Rollout step 5">
      <KitGroup
        title="Closed"
        description="Fields have no hover style, so Hover matches Default. Focus is forced on the field element; an open dropdown gives the field the same look (see below). Dropdowns of these open in the usual portal when clicked."
      >
        <KitMatrix
          label="Select-like components by state"
          rowHeader="Component"
          columns={[...SELECT_STATES.map(({ label, force }) => ({ label, force })), { label: "Left icon" }]}
          rows={ROWS.map(({ key, label, render, leftIcon }) => ({
            key,
            label,
            cells: [...SELECT_STATES.map(({ state }) => render(state)), leftIcon?.() ?? null],
          }))}
        />
      </KitGroup>

      <KitGroup
        title="Open dropdowns"
        description="Rendered inline and held open, without focus: the open field keeps the focus look."
      >
        <div className={classes.frames}>
          <OverlayFrame label="Select: group labels, current value checked, disabled option" height={330} width={320}>
            <Select
              label="Default role"
              className={classes.wideField}
              data={GROUPED_ROLES}
              defaultValue="member"
              dropdownOpened
              comboboxProps={INLINE_FLOATING}
            />
          </OverlayFrame>
          <OverlayFrame label="Combobox primitives: option states, icons and group labels" height={380} width={320}>
            <OptionStatesDropdown />
          </OverlayFrame>
          <OverlayFrame label="Empty state" height={180} width={320}>
            <Select
              label="Property"
              className={classes.wideField}
              data={["Status", "Owner", "Due date"]}
              searchable
              searchValue="Budget"
              onSearchChange={noop}
              nothingFoundMessage="No properties found"
              dropdownOpened
              comboboxProps={INLINE_FLOATING}
            />
          </OverlayFrame>
          <OverlayFrame label="MultiSelect with pills" height={300} width={320}>
            <MultiSelect
              label="Groups"
              className={classes.wideField}
              data={GROUPS}
              defaultValue={["Design", "Support"]}
              dropdownOpened
              comboboxProps={INLINE_FLOATING}
            />
          </OverlayFrame>
          <OverlayFrame label="Select, md: Mantine's option size with the Layered colors" height={380} width={320}>
            <Select
              size="md"
              label="Default role"
              className={classes.wideField}
              data={GROUPED_ROLES}
              defaultValue="admin"
              dropdownOpened
              comboboxProps={INLINE_FLOATING}
            />
          </OverlayFrame>
          <OverlayFrame label="Inline variant in a table: default, disabled, open" height={330} width={360}>
            <InlineSelectTable />
          </OverlayFrame>
        </div>
      </KitGroup>
    </KitSection>
  );
}
