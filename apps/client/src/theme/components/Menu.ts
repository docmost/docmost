import { Menu } from "@mantine/core";
import { featureStyledParts, docmostPartClassNames } from "./feature-class-names";
import classes from "./Menu.module.css";

const MENU_PART_GROUPS = [["dropdown", "arrow"], ["item", "itemSection", "chevron"], ["label"], ["divider"]] as const;

// Menu renders Popover under its own name, so the dropdown and arrow classes reach menus only through this extend;
// submenus render Popover under the Popover name and take that module too. No default props: they would not reach
// the Popover inside, which reads defaults under the Popover name.
export const menuTheme = Menu.extend({
  classNames: (theme, props, ctx) => {
    if (props.unstyled) return {};
    return docmostPartClassNames(MENU_PART_GROUPS, classes, featureStyledParts(theme, props, ctx));
  },
});
