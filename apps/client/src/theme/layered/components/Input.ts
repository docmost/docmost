import { Input, InputPlaceholder } from "@mantine/core";
import type { InputProps, InputVariant, Primitive } from "@mantine/core";
import cx from "clsx";
import classes from "./Input.module.css";

declare module "@mantine/core" {
  // variant="inline": the borderless select for table rows (Input.module.css).
  export interface SelectProps<Value extends Primitive = string> {
    variant?: InputVariant | "inline";
  }
}

// Combobox.Search is styled in Combobox.module.css and Menu.Search keeps Mantine's; Spotlight is excluded in the module.
const SEARCH_SELECTORS = new Set(["Combobox", "Menu"]);
const TEXTAREA_SELECTORS = new Set(["Textarea", "JsonInput"]);

type LayeredInputProps = Pick<InputProps, "unstyled" | "variant" | "pointer" | "__staticSelector"> & {
  readOnly?: boolean;
};

// A Select that is not searchable sets readOnly (with pointer) only to block typing.
export function isLayeredReadOnly({ readOnly, pointer, __staticSelector }: LayeredInputProps) {
  return !!readOnly && !(pointer && __staticSelector === "Select");
}

// Default and filled fields share the Layered field; props are the outer component's (TextInput, Select...).
export const layeredInput = Input.extend({
  classNames: (_theme, props: LayeredInputProps) => {
    if (props.unstyled || props.variant === "unstyled" || SEARCH_SELECTORS.has(props.__staticSelector)) return {};
    // The inline variant: a borderless select in a table row.
    const inline = props.variant === "inline";
    return {
      wrapper: cx(classes.wrapper, isLayeredReadOnly(props) && classes.readOnly, inline && classes.inline),
      input: cx(
        classes.input,
        TEXTAREA_SELECTORS.has(props.__staticSelector) && classes.textarea,
        inline && classes.inlineInput,
      ),
    };
  },
});

// Picker placeholders keep their color in an error, which leaves the field text color alone.
export const layeredInputPlaceholder = InputPlaceholder.extend({
  classNames: (_theme, props) => (props.unstyled ? {} : { placeholder: classes.placeholder }),
});
