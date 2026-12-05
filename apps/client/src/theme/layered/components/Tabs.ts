import { Tabs } from "@mantine/core";
import { featureStyledParts, layeredPartClassNames } from "./feature-class-names";
import classes from "./Tabs.module.css";

const TABS_PART_GROUPS = [["list"], ["tab"]] as const;

// The default variant only: pills and outline tabs keep Mantine's look.
export const layeredTabs = Tabs.extend({
  classNames: (theme, props, ctx) => {
    if (props.unstyled || (props.variant ?? "default") !== "default") return {};
    return layeredPartClassNames(TABS_PART_GROUPS, classes, featureStyledParts(theme, props, ctx));
  },
});
