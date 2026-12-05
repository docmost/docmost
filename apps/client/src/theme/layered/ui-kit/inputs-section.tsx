import type { ReactNode } from "react";
import { NumberInput, PasswordInput, Textarea, TextInput } from "@mantine/core";
import type { MantineSize } from "@mantine/core";
import { IconLock, IconMail } from "@tabler/icons-react";
import { KitGroup, KitMatrix, KitSection } from "./kit-primitives";
import { FORCE_FOCUS_INPUT } from "./kit-utils";
import classes from "./ui-kit.module.css";

type FieldState = "default" | "focus" | "disabled" | "error" | "readOnly";

const FIELD_STATES: { state: FieldState; label: string }[] = [
  { state: "default", label: "Default" },
  { state: "focus", label: "Focus" },
  { state: "disabled", label: "Disabled" },
  { state: "error", label: "Error" },
  { state: "readOnly", label: "Read-only" },
];

// The variants and sizes forms and toolbars use; sm is Mantine's default size.
const ROWS: { variant: "default" | "filled"; size: MantineSize }[] = [
  { variant: "default", size: "sm" },
  { variant: "default", size: "xs" },
  { variant: "filled", size: "sm" },
  { variant: "filled", size: "xs" },
];

interface BaseProps {
  variant: "default" | "filled";
  size: MantineSize;
  className: string;
}

// Props for a state. The default state shows the label extras: required asterisk and description.
function stateProps(state: FieldState, error: string) {
  switch (state) {
    case "default":
      return { required: true, description: "Shown to everyone in the workspace" };
    case "focus":
      return { attributes: FORCE_FOCUS_INPUT };
    case "disabled":
      return { disabled: true };
    case "error":
      return { error };
    case "readOnly":
      return {
        readOnly: true,
        rightSection: <IconLock size={16} aria-hidden />,
        description: "Managed by your identity provider",
      };
  }
}

// The default state shows the placeholder; the others show a value.
const valueFor = (state: FieldState, value: string) => (state === "default" ? undefined : value);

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
      columns={[...FIELD_STATES, ...extraColumns].map(({ label }) => ({ label }))}
      rows={ROWS.map(({ variant, size }) => {
        const base = { variant, size, className: classes.field };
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

export function InputsSection() {
  return (
    <KitSection id="inputs" title="Form inputs" step="Rollout step 4">
      <KitGroup
        title="TextInput"
        description="Mantine inputs have no hover style today, so there is no hover column. Focus is forced on the field element."
      >
        <FieldMatrix
          name="TextInput"
          render={(base, state) => (
            <TextInput
              {...base}
              {...stateProps(state, "Use at least 3 characters")}
              label="Space name"
              placeholder="e.g. Engineering"
              defaultValue={state === "error" ? "En" : valueFor(state, "Engineering")}
            />
          )}
          extraColumns={[
            {
              label: "Left icon",
              render: (base) => (
                <TextInput
                  {...base}
                  label="Email"
                  placeholder="name@company.com"
                  leftSection={<IconMail size={16} aria-hidden />}
                />
              ),
            },
            {
              label: "Loading",
              render: (base) => <TextInput {...base} label="Space name" defaultValue="Engineering" loading />,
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
              placeholder="What is this space for?"
              defaultValue={valueFor(state, "Design reviews, specs and research notes.")}
              rows={3}
            />
          )}
        />
      </KitGroup>

      <KitGroup title="NumberInput">
        <FieldMatrix
          name="NumberInput"
          render={(base, state) => (
            <NumberInput
              {...base}
              {...stateProps(state, "Enter a number from 1 to 365")}
              label="Retention days"
              placeholder="30"
              defaultValue={state === "error" ? 0 : valueFor(state, "30")}
            />
          )}
        />
      </KitGroup>

      <KitGroup
        title="PasswordInput"
        description="The visibility toggle is the right section, so there is no read-only lock variant."
      >
        <FieldMatrix
          name="PasswordInput"
          render={(base, state) =>
            state === "readOnly" ? null : (
              <PasswordInput
                {...base}
                {...stateProps(state, "Use at least 8 characters")}
                label="Password"
                placeholder="Your password"
                defaultValue={state === "error" ? "short" : valueFor(state, "correct-horse-battery")}
              />
            )
          }
        />
      </KitGroup>
    </KitSection>
  );
}
