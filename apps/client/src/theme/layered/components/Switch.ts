import { Switch } from "@mantine/core";
import cx from "clsx";
import { lyColorVar } from "../css-variables";
import { isLayeredToggleSize } from "./Checkbox";
import classes from "./Switch.module.css";

// The 34x20 track and 16px thumb at xs, sm and unsized; the thumb inset is Mantine's track label padding.
const LAYERED_TRACK = {
  "--switch-width": "var(--ly-switch-width)",
  "--switch-height": "var(--ly-switch-height)",
  "--switch-thumb-size": "var(--ly-switch-thumb-size)",
  "--switch-track-label-padding": "var(--ly-switch-thumb-inset)",
};

export const layeredSwitch = Switch.extend({
  defaultProps: { withThumbIndicator: false },
  classNames: (_theme, props) =>
    props.unstyled
      ? {}
      : {
          root: cx(isLayeredToggleSize(props.size) && classes.compact),
          input: classes.input,
          track: classes.track,
          thumb: classes.thumb,
          label: classes.label,
        },
  vars: (_theme, props) => ({
    root: {
      ...(isLayeredToggleSize(props.size) && LAYERED_TRACK),
      // Mantine's own default is the primary color, set in its stylesheet; a color prop keeps its value.
      "--switch-color": props.color ? undefined : lyColorVar("accent", "var(--mantine-primary-color-filled)"),
    },
  }),
});
