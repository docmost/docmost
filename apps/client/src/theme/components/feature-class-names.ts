import type { MantineTheme } from "@mantine/core";

type ClassNamesInput = Record<string, string | undefined> | ((theme: MantineTheme, props: unknown, ctx: unknown) => unknown);

// Parts a component's own classNames prop styles, from an object, a function or an array of either.
export function featureStyledParts(theme: MantineTheme, props: { classNames?: unknown }, ctx: unknown): Set<string> {
  const inputs = (Array.isArray(props.classNames) ? props.classNames : [props.classNames]) as ClassNamesInput[];
  const parts = new Set<string>();
  for (const input of inputs) {
    const resolved = (typeof input === "function" ? input(theme, props, ctx) : input) as Record<string, unknown>;
    for (const [part, className] of Object.entries(resolved ?? {})) {
      if (className) parts.add(part);
    }
  }
  return parts;
}

// Docmost classes per group of parts drawn together; a feature that styles one part of a group keeps the whole group.
export function docmostPartClassNames<Part extends string>(
  groups: readonly (readonly Part[])[],
  classes: Readonly<Record<string, string>>,
  owned: ReadonlySet<string>,
): Partial<Record<Part, string>> {
  const result: Partial<Record<Part, string>> = {};
  for (const group of groups) {
    if (group.some((part) => owned.has(part))) continue;
    for (const part of group) result[part] = classes[part];
  }
  return result;
}
