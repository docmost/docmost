import { TextInput, type TextInputProps } from "@mantine/core";
import { IconSearch } from "@tabler/icons-react";
import cx from "clsx";
import classes from "./search-input.module.css";

export interface SearchInputProps extends TextInputProps {
  // Key hint shown on the right. It only displays the key and doesn't add a shortcut.
  keyHint?: string;
}

// TextInput with a search icon. All TextInput props and the ref pass through.
export function SearchInput({ keyHint, leftSection, rightSection, classNames, ...others }: SearchInputProps) {
  return (
    <TextInput
      {...others}
      leftSection={leftSection === undefined ? <IconSearch className={classes.icon} aria-hidden /> : leftSection}
      rightSection={
        rightSection === undefined && keyHint ? (
          <kbd className={classes.keyHint} aria-hidden>
            {keyHint}
          </kbd>
        ) : (
          rightSection
        )
      }
      classNames={(theme, props, ctx) => {
        const caller = typeof classNames === "function" ? classNames(theme, props, ctx) : classNames;
        return { ...caller, wrapper: cx(classes.wrapper, caller?.wrapper), input: cx(classes.input, caller?.input) };
      }}
    />
  );
}
