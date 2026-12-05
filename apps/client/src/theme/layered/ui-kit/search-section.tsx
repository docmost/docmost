import { Button, Combobox, InputBase, Menu, Text, useCombobox } from "@mantine/core";
import { IconChevronDown, IconFileText, IconSearch, IconUser } from "@tabler/icons-react";
import { SearchInput } from "@/components/ui/search-input";
import { SearchControl } from "@/features/search/components/search-control";
import { KitGroup, KitMatrix, KitSection, OverlayFrame, StateGrid } from "./kit-primitives";
import type { KitColumn } from "./kit-primitives";
import { FORCE_FOCUS_INPUT, INLINE_FLOATING, noop } from "./kit-utils";
import classes from "./ui-kit.module.css";

type SearchState = "placeholder" | "hover" | "focus" | "value" | "disabled" | "keyHint";

const SEARCH_STATES: (KitColumn & { state: SearchState })[] = [
  { state: "placeholder", label: "Default" },
  { state: "hover", label: "Hover", force: "hover" },
  { state: "focus", label: "Focus" },
  { state: "value", label: "With value" },
  { state: "disabled", label: "Disabled" },
  { state: "keyHint", label: "Key hint" },
];

// Both variants look the same in light; dark keeps each caller's variant.
const ROWS = [
  {
    variant: "default",
    name: "Default variant",
    detail: "List pages, verified pages, label page, chat history, base pickers",
  },
  {
    variant: "filled",
    name: "Filled variant",
    detail: "Destination and template pickers, filter menus; no key hint in pickers",
  },
] as const;

function SearchCell({ variant, state, label }: { variant: "default" | "filled"; state: SearchState; label: string }) {
  return (
    <SearchInput
      variant={variant}
      className={classes.field}
      placeholder="Search members..."
      aria-label={`Search members (${variant}, ${label})`}
      defaultValue={state === "value" || state === "disabled" ? "Alex" : undefined}
      disabled={state === "disabled"}
      attributes={state === "focus" ? FORCE_FOCUS_INPUT : undefined}
      keyHint={state === "keyHint" ? "/" : undefined}
    />
  );
}

const PAGES = ["Roadmap", "Release notes", "Onboarding"];

// A custom combobox with Combobox.Search, styled through the theme's Combobox search class.
function ComboboxSearchDropdown({ focused }: { focused?: boolean }) {
  const combobox = useCombobox({ opened: true });
  return (
    <Combobox store={combobox} onOptionSubmit={noop} {...INLINE_FLOATING}>
      <Combobox.Target withAriaAttributes={false}>
        <InputBase
          component="button"
          type="button"
          pointer
          className={classes.wideField}
          rightSection={<Combobox.Chevron />}
          rightSectionPointerEvents="none"
          aria-label={focused ? "Home page, search focused" : "Home page"}
        >
          Roadmap
        </InputBase>
      </Combobox.Target>
      <Combobox.Dropdown>
        <Combobox.Search
          leftSection={<IconSearch size={16} aria-hidden />}
          placeholder="Search pages..."
          aria-label={focused ? "Search pages (focus)" : "Search pages"}
          data-ly-force={focused ? "focus" : undefined}
        />
        <Combobox.Options>
          {PAGES.map((page) => (
            <Combobox.Option value={page} key={page} active={page === "Roadmap"} className={classes.optionRow}>
              <IconFileText size={16} aria-hidden />
              <span className={classes.optionLabel}>{page}</span>
            </Combobox.Option>
          ))}
        </Combobox.Options>
      </Combobox.Dropdown>
    </Combobox>
  );
}

export function SearchSection() {
  return (
    <KitSection id="search" title="Search fields" step="Rollout step 6">
      <KitGroup
        title="SearchInput"
        description="32px at every size, with 13px text and a 15px search icon. Search fields have no hover style, so Hover matches Default. Focus is forced on the field element. The key hint shows only where the field already responds to that key, which no field does yet."
      >
        <KitMatrix
          label="SearchInput by state"
          rowHeader="Variant"
          columns={SEARCH_STATES.map(({ label, force }) => ({ label, force }))}
          rows={ROWS.map(({ variant, name, detail }) => ({
            key: variant,
            label: (
              <>
                <Text size="sm">{name}</Text>
                <Text size="xs" c="dimmed">
                  {detail}
                </Text>
              </>
            ),
            cells: SEARCH_STATES.map(({ state, label }) =>
              state === "keyHint" && variant === "filled" ? null : (
                <SearchCell variant={variant} state={state} label={label} />
              ),
            ),
          }))}
        />
      </KitGroup>

      <KitGroup
        title="Inside a dropdown"
        description="Full width inside the dropdown padding, no key hint. Rendered inline and held open."
      >
        <div className={classes.frames}>
          <OverlayFrame label="Filter menu: SearchInput at the top" height={260} width={320}>
            <Menu opened trapFocus={false} returnFocus={false} position="bottom-start" width={260} {...INLINE_FLOATING}>
              <Menu.Target>
                <Button variant="default" size="xs" rightSection={<IconChevronDown size={14} aria-hidden />}>
                  Creator
                </Button>
              </Menu.Target>
              <Menu.Dropdown>
                <SearchInput
                  variant="filled"
                  placeholder="Find a user"
                  aria-label="Find a user"
                  styles={{ input: { marginBottom: 8 } }}
                />
                <Menu.Item leftSection={<IconUser size={16} aria-hidden />}>Anyone</Menu.Item>
                <Menu.Item leftSection={<IconUser size={16} aria-hidden />}>Alex Chen</Menu.Item>
                <Menu.Item leftSection={<IconUser size={16} aria-hidden />}>Sam Taylor</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </OverlayFrame>
          <OverlayFrame label="Combobox.Search at rest" height={260} width={320}>
            <ComboboxSearchDropdown />
          </OverlayFrame>
          <OverlayFrame label="Combobox.Search with focus" height={260} width={320}>
            <ComboboxSearchDropdown focused />
          </OverlayFrame>
        </div>
      </KitGroup>

      <KitGroup title="Unchanged" description="The header search is a button that opens search, so it keeps today's look.">
        <StateGrid
          cells={[
            { label: "Header search: default", node: <SearchControl /> },
            { label: "Header search: focus", node: <SearchControl data-ly-force="focus" /> },
          ]}
        />
      </KitGroup>
    </KitSection>
  );
}
