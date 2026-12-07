import { Switch } from "@mantine/core";
import cx from "clsx";
import { docmostColorVar } from "../css-variables";
import { isDocmostToggleSize } from "./Checkbox";
import classes from "./Switch.module.css";

// The 34x20 track and 16px thumb at xs, sm and unsized; the thumb inset is Mantine's track label padding.
const DOCMOST_TRACK = {
  "--switch-width": "var(--docmost-switch-width)",
  "--switch-height": "var(--docmost-switch-height)",
  "--switch-thumb-size": "var(--docmost-switch-thumb-size)",
  "--switch-track-label-padding": "var(--docmost-switch-thumb-inset)",
};

export const switchTheme = Switch.extend({
  defaultProps: { withThumbIndicator: false },
  classNames: (_theme, props) =>
    props.unstyled
      ? {}
      : {
          root: cx(isDocmostToggleSize(props.size) && classes.compact),
          input: classes.input,
          track: classes.track,
          thumb: classes.thumb,
          label: classes.label,
        },
  vars: (_theme, props) => ({
    root: {
      ...(isDocmostToggleSize(props.size) && DOCMOST_TRACK),
      // Mantine's own default is the primary color, set in its stylesheet; a color prop keeps its value.
      "--switch-color": props.color ? undefined : docmostColorVar("accent", "var(--mantine-primary-color-filled)"),
    },
  }),
});
