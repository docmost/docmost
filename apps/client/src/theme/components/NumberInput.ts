import { NumberInput } from "@mantine/core";
import classes from "./NumberInput.module.css";

// root reaches the NumberInput's Input.Wrapper root, which holds the controls column widths.
export const numberInputTheme = NumberInput.extend({
  classNames: (_theme, props) =>
    props.unstyled ? {} : { root: classes.root, controls: classes.controls, control: classes.control },
});
