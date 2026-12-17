import { Tooltip } from "@mantine/core";
import type { MantineThemeComponent } from "@mantine/core";
import { featureStyledParts, docmostPartClassNames } from "./feature-class-names";
import classes from "./Tooltip.module.css";

const TOOLTIP_PART_GROUPS = [["tooltip", "arrow"]] as const;

export const tooltipTheme: MantineThemeComponent = Tooltip.extend({
  classNames: (theme, props, ctx) =>
    props.unstyled ? {} : docmostPartClassNames(TOOLTIP_PART_GROUPS, classes, featureStyledParts(theme, props, ctx)),
});
