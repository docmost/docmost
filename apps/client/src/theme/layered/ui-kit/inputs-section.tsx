import type { ReactNode } from "react";
import { NumberInput, PasswordInput, Select, Textarea, TextInput } from "@mantine/core";
import type { MantineSize } from "@mantine/core";
import { IconLock, IconMail } from "@tabler/icons-react";
import { KitGroup, KitMatrix, KitSection } from "./kit-primitives";
import type { KitColumn } from "./kit-primitives";
import { FORCE_FOCUS_INPUT } from "./kit-utils";
import classes from "./ui-kit.module.css";

type FieldState = "placeholder" | "hover" | "focus" | "value" | "error" | "disabled" | "readOnly";

const FIELD_STATES: (KitColumn & { state: FieldState })[] = [
  { state: "placeholder", label: "Default" },
  { state: "hover", label: "Hover", force: "hover" },
  { state: "focus", label: "Focus" },
  { state: "value", label: "With value" },
  { state: "error", label: "Error" },
  { state: "disabled", label: "Disabled" },
  { state: "readOnly", label: "Read-only" },
];

// Both variants get the Layered field; sm (Mantine's default) is the form size, xs the toolbar size.
const ROWS: { variant: "default" | "filled"; size: MantineSize }[] = [
  { variant: "default", size: "sm" },
  { variant: "default", size: "xs" },
  { variant: "filled", size: "sm" },
  { variant: "filled", size: "xs" },
];

// Every cell shows the label extras: required asterisk and description.
interface BaseProps {
  variant: "default" | "filled";
  size: MantineSize;
  className: string;
  required: true;
}

function stateProps(state: FieldState, error: string) {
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
const valueFor = <T,>(state: FieldState, value: T) =>
  state === "placeholder" || state === "hover" ? undefined : value;

interface FieldMatrixProps {
  name: string;
  render: (base: BaseProps, state: FieldState) => ReactNode;
  extraColumns?: { label: string; render: (base: BaseProps) => ReactNode }[];
}

function FieldMatrix({ name, render, extraColumns = [] }: FieldMatrixProps) {
  return (
    <KitMatrix
      label={`${name} by state`}
      rowHeader="Variant, size"
      columns={[
        ...FIELD_STATES.map(({ label, force }) => ({ label, force })),
        ...extraColumns.map(({ label }) => ({ label })),
      ]}
      rows={ROWS.map(({ variant, size }) => {
        const base: BaseProps = { variant, size, className: classes.field, required: true };
        return {
          key: `${variant}-${size}`,
          label: `${variant}, ${size}`,
          cells: [
            ...FIELD_STATES.map(({ state }) => render(base, state)),
            ...extraColumns.map((column) => column.render(base)),
          ],
        };
      })}
    />
  );
}

const ROLES = ["Owner", "Admin", "Member"];

export function InputsSection() {
  return (
    <KitSection id="inputs" title="Form inputs" step="Rollout step 4">
      <KitGroup
        title="TextInput"
        description="Inputs have no hover style, so Hover matches Default. Focus is forced on the field element. The read-only lock is a right section the feature passes."
      >
        <FieldMatrix
          name="TextInput"
          render={(base, state) => (
            <TextInput
              {...base}
              {...stateProps(state, "Use at least 3 characters")}
              label="Space name"
              description="Shown to everyone in the workspace"
              placeholder="e.g. Engineering"
              defaultValue={state === "error" ? "En" : valueFor(state, "Engineering")}
              rightSection={state === "readOnly" ? <IconLock size={16} aria-hidden /> : undefined}
            />
          )}
          extraColumns={[
            {
              label: "Left icon",
              render: (base) => (
                <TextInput
                  {...base}
                  label="Email"
                  description="Where invitations go"
                  placeholder="name@company.com"
                  leftSection={<IconMail size={16} aria-hidden />}
                />
              ),
            },
            {
              label: "Loading",
              render: (base) => (
                <TextInput
                  {...base}
                  label="Space name"
                  description="Checking the name"
                  defaultValue="Engineering"
                  loading
                />
              ),
            },
          ]}
        />
      </KitGroup>

      <KitGroup title="Textarea">
        <FieldMatrix
          name="Textarea"
          render={(base, state) => (
            <Textarea
              {...base}
              {...stateProps(state, "Keep it under 250 characters")}
              label="Description"
              description="Shown on the space home page"
              placeholder="What is this space for?"
              defaultValue={valueFor(state, "Design reviews, specs and research notes.")}
              rows={3}
            />
          )}
        />
      </KitGroup>

      <KitGroup title="NumberInput" description="The step controls are the right section; Hover shows their hover.">
        <FieldMatrix
          name="NumberInput"
          render={(base, state) => (
            <NumberInput
              {...base}
              {...stateProps(state, "Enter a number from 1 to 365")}
              label="Retention days"
              description="Days before deleted pages are removed"
              placeholder="30"
              defaultValue={state === "error" ? 0 : valueFor(state, 30)}
            />
          )}
        />
      </KitGroup>

      <KitGroup title="PasswordInput" description="The visibility toggle is the right section.">
        <FieldMatrix
          name="PasswordInput"
          render={(base, state) => (
            <PasswordInput
              {...base}
              {...stateProps(state, "Use at least 8 characters")}
              label="Password"
              description="At least 8 characters"
              placeholder="Your password"
              defaultValue={state === "error" ? "short" : valueFor(state, "correct-horse-battery")}
            />
          )}
        />
      </KitGroup>

      <KitGroup
        title="Select trigger"
        description="The field only; the Selects section shows the chevron, dropdowns and options. The read-only cell is searchable: a Select that is not searchable sets readOnly itself, so it keeps the editable look."
      >
        <FieldMatrix
          name="Select trigger"
          render={(base, state) => (
            <Select
              {...base}
              {...stateProps(state, "Pick a role")}
              label="Role"
              description="What they can change"
              placeholder="Pick a role"
              data={ROLES}
              searchable={state === "readOnly"}
              defaultValue={valueFor(state, "Member") ?? null}
            />
          )}
        />
      </KitGroup>
    </KitSection>
  );
}
