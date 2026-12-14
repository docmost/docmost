import {
  Badge,
  createTheme,
  CSSVariablesResolver,
  MantineColorsTuple,
  Menu,
  MenuSub,
  mergeThemeOverrides,
  Portal,
  ScrollArea,
  Tabs,
  Tooltip,
  v8CssVariablesResolver,
} from "@mantine/core";
import { withDocmostCssVariables } from "@/theme/css-variables";
import { docmostThemeOverride } from "@/theme/theme-override";

// Without a target every Portal finds the shared node with a document-wide
// querySelector, and each closed tooltip and popover on a page mounts one.
const sharedPortalNode = document.createElement("div");
sharedPortalNode.setAttribute("data-portal", "true");
sharedPortalNode.setAttribute("data-mantine-shared-portal-node", "true");
document.body.appendChild(sharedPortalNode);

const blue: MantineColorsTuple = [
  "#e7f3ff",
  "#d0e4ff",
  "#a1c6fa",
  "#6ea6f6",
  "#458bf2",
  "#2b7af1",
  "#0b60d8",
  "#1b72f2",
  "#0056c1",
  "#004aac",
];

const red: MantineColorsTuple = [
  "#ffebeb",
  "#fad7d7",
  "#eeadad",
  "#e3807f",
  "#da5a59",
  "#d54241",
  "#d43535",
  "#bc2727",
  "#a82022",
  "#93151b",
];

const docmostTheme = createTheme({
  colors: {
    blue,
    red,
  },
  primaryColor: "blue",
  defaultRadius: 'sm',
  components: {
    Portal: Portal.extend({
      defaultProps: { target: sharedPortalNode },
    }),
    Tooltip: Tooltip.extend({
      defaultProps: {
        events: { hover: true, focus: true, touch: false },
      },
    }),
    // Lets a diagonal move to a submenu's lower options cross the next submenu row without opening it.
    MenuSub: MenuSub.extend({
      defaultProps: { openDelay: 120 },
    }),
    // Lets long names in a menu row truncate inside the row instead of pushing past the menu edge.
    Menu: Menu.extend({
      styles: { itemLabel: { minWidth: 0 } },
    }),
    // Size badges to their content; fit-content collapses inside table cells.
    Badge: Badge.extend({
      styles: (_theme, props) => ({
        root:
          props.fullWidth || props.circle
            ? {}
            : { width: "max-content", maxWidth: "100%" },
      }),
    }),
    // Keep vertical-only lists at their own width; Autosize widens content to its longest unbroken word.
    ScrollArea: ScrollArea.extend({
      styles: (_theme, props) => ({
        content:
          props.scrollbars === "y"
            ? { minWidth: "100%", overflowWrap: "anywhere" }
            : {},
      }),
    }),
    Tabs: Tabs.extend({
      vars: (theme, props) => ({
        root: {
          ...(props.color === "dark" && {
            "--tabs-color": "var(--mantine-color-dark-default)",
          }),
        },
      }),
    }),
  },
  /***
  components: {
    ActionIcon: ActionIcon.extend({
      vars: (_theme, props) => {
        return {
          root: {
            ...(props.variant === "subtle" &&
              props.color === "dark" && {
                "--ai-color": "var(--mantine-color-default-color)",
                "--ai-hover": "var(--mantine-color-default-hover)",
              }),
          },
        };
      },
    }),
  },
  ***/
});

export const theme = mergeThemeOverrides(docmostTheme, docmostThemeOverride);

const docmostCssResolver: CSSVariablesResolver = (theme) => ({
  variables: {
    ...v8CssVariablesResolver(theme).variables,
    "--input-error-size": theme.fontSizes.sm,
  },
  light: {
    ...v8CssVariablesResolver(theme).light,
    "--mantine-color-dimmed": "#4b5563",
    "--mantine-color-dark-light-color": "#4e5359",
    "--mantine-color-dark-light-hover": "var(--mantine-color-gray-light-hover)",
    // Override the semantic error color so input error text / borders /
    // required asterisks meet WCAG AA 4.5:1 contrast on the filled-input
    // background (#f1f3f5). red.6 (#d43535) lands at 4.36:1; red.7 (#bc2727)
    // gives ~5.7:1. Does not affect other red usages.
    "--mantine-color-error": "var(--mantine-color-red-7)",
    // Bump subtle-gray icon/text color from gray.6 (#868e96, 2.99:1 on filled
    // input — fails WCAG AA 3:1 for non-text) to gray.7 (#495057, 7.35:1).
    // Affects ActionIcon variant="subtle" color="gray" (password visibility
    // toggle, row action menus, etc.).
    "--mantine-color-gray-light-color": "var(--mantine-color-gray-7)",
    // Bump input placeholder color from gray.5 (#adb5bd, 1.87:1 on filled
    // input — fails WCAG AA 4.5:1) to #686868 (5.01:1 on filled, 5.57:1 on
    // white). Halfway between Mantine's gray.6 and gray.7 so the placeholder
    // stays visually distinct from real text while clearing the bar with a
    // safe margin. Affects placeholders across all Mantine inputs.
    "--mantine-color-placeholder": "#686868",
    // Bump variant="light" red text from red.6 (#d43535, 4.17:1 on the
    // 10% red-over-white blended pink background — fails WCAG AA 4.5:1)
    // to red.7 (#bc2727, 5.26:1). Affects every <Button color="red"
    // variant="light"> and matching Badge / Text usages (destructive
    // actions, red badges).
    "--mantine-color-red-light-color": "var(--mantine-color-red-7)",
    // Bump variant="light" green text. Green is inherently bright in
    // luminance, so even Mantine's green.9 (#2b8a3e, 3.78:1) fails 4.5:1
    // on the light-green bg. Use a custom dark green (#1b5e20, Material
    // green 900) outside the standard palette range. New contrast:
    // ~6.8:1. Affects every <Badge color="green" variant="light"> and
    // matching Button / Text usages.
    "--mantine-color-green-light-color": "#1B5E20",
    "--mantine-color-orange-light-color": "#a63508",
  },
  dark: {
    ...v8CssVariablesResolver(theme).dark,
    "--mantine-color-dark-light-color": "var(--mantine-color-gray-4)",
    "--mantine-color-dark-light-hover": "var(--mantine-color-default-hover)",
    // Mantine's dark placeholder (dark.3, about 2.8:1) fails WCAG AA 4.5:1.
    // #9a9a9a gives 4.83:1 on dark.6 popovers and 5.52:1 on the dark.7 body.
    "--mantine-color-placeholder": "#9a9a9a",
  },
});

export const mantineCssResolver = withDocmostCssVariables(docmostCssResolver);
