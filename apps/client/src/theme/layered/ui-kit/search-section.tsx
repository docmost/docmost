import type { ReactNode } from "react";
import { Button, Menu, Text, TextInput } from "@mantine/core";
import { IconChevronDown, IconSearch, IconUser } from "@tabler/icons-react";
import { SearchControl } from "@/features/search/components/search-control";
import { KitGroup, KitMatrix, KitSection, OverlayFrame } from "./kit-primitives";
import { FORCE_FOCUS_INPUT, INLINE_FLOATING } from "./kit-utils";
import classes from "./ui-kit.module.css";

type SearchState = "placeholder" | "value" | "focus" | "disabled";

const SEARCH_STATES: { state: SearchState; label: string }[] = [
  { state: "placeholder", label: "Placeholder" },
  { state: "value", label: "Value" },
  { state: "focus", label: "Focus" },
  { state: "disabled", label: "Disabled" },
];

function stateProps(state: SearchState, value: string) {
  return {
    defaultValue: state === "placeholder" ? undefined : value,
    disabled: state === "disabled",
    attributes: state === "focus" ? FORCE_FOCUS_INPUT : undefined,
  };
}

interface SearchPattern {
  key: string;
  name: string;
  detail: string;
  render: (state: SearchState) => ReactNode;
}

const PATTERNS: SearchPattern[] = [
  {
    key: "picker",
    name: "Picker search",
    detail: "filled, sm: destination and template pickers, filter menus",
    render: (state) => (
      <TextInput
        {...stateProps(state, "Roadmap")}
        variant="filled"
        className={classes.wideField}
        leftSection={<IconSearch size={16} aria-hidden />}
        placeholder="Search pages and spaces..."
        aria-label="Search pages and spaces"
      />
    ),
  },
  {
    key: "list",
    name: "List search",
    detail: "default, sm: SearchInput on list pages",
    render: (state) => (
      <TextInput
        {...stateProps(state, "Roadmap")}
        size="sm"
        className={classes.field}
        leftSection={<IconSearch size={16} aria-hidden />}
        placeholder="Search..."
        aria-label="Search"
      />
    ),
  },
  {
    key: "compact",
    name: "Compact search",
    detail: "default, xs: base property pickers",
    render: (state) => (
      <TextInput
        {...stateProps(state, "Date")}
        size="xs"
        className={classes.field}
        leftSection={<IconSearch size={14} aria-hidden />}
        placeholder="Find a property type"
        aria-label="Find a property type"
      />
    ),
  },
  {
    key: "header",
    name: "Header search",
    detail: "SearchControl, a button that opens search",
    render: (state) => {
      if (state === "placeholder") return <SearchControl />;
      if (state === "focus") return <SearchControl data-ly-force="focus" />;
      return null;
    },
  },
];

export function SearchSection() {
  return (
    <KitSection id="search" title="Search fields" step="Rollout step 6">
      <KitGroup title="Search patterns" description="Search fields have no hover style today.">
        <KitMatrix
          label="Search fields by state"
          rowHeader="Pattern"
          columns={SEARCH_STATES.map(({ label }) => ({ label }))}
          rows={PATTERNS.map(({ key, name, detail, render }) => ({
            key,
            label: (
              <>
                <Text size="sm">{name}</Text>
                <Text size="xs" c="dimmed">
                  {detail}
                </Text>
              </>
            ),
            cells: SEARCH_STATES.map(({ state }) => render(state)),
          }))}
        />
      </KitGroup>

      <KitGroup title="Inside a dropdown" description="The search field at the top of a filter menu.">
        <OverlayFrame label="Filter menu with a search field" height={280} width={320}>
          <Menu opened trapFocus={false} returnFocus={false} position="bottom-start" width={260} {...INLINE_FLOATING}>
            <Menu.Target>
              <Button variant="default" size="xs" rightSection={<IconChevronDown size={14} aria-hidden />}>
                Creator
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              <TextInput
                variant="filled"
                size="sm"
                mb="xs"
                leftSection={<IconSearch size={16} aria-hidden />}
                placeholder="Find a user"
                aria-label="Find a user"
              />
              <Menu.Item leftSection={<IconUser size={16} aria-hidden />}>Anyone</Menu.Item>
              <Menu.Item leftSection={<IconUser size={16} aria-hidden />}>Alex Chen</Menu.Item>
              <Menu.Item leftSection={<IconUser size={16} aria-hidden />}>Sam Taylor</Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </OverlayFrame>
      </KitGroup>
    </KitSection>
  );
}
