import { InputWrapper } from "@mantine/core";
import classes from "./InputWrapper.module.css";

// Every input built on Input.Wrapper reads these defaults; a feature's own inputWrapperOrder still wins.
export const layeredInputWrapper = InputWrapper.extend({
  defaultProps: { inputWrapperOrder: ["label", "input", "description", "error"] },
  classNames: (_theme, props) =>
    props.unstyled ? {} : { label: classes.label, description: classes.description, error: classes.error },
});
