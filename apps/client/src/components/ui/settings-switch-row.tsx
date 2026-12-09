import { Children, useId, type ReactNode } from "react";
import { Switch, type SwitchProps } from "@mantine/core";
import cx from "clsx";
import classes from "./settings-row.module.css";

export interface SettingsSwitchRowProps extends Omit<SwitchProps, "label" | "description" | "children"> {
  label: ReactNode;
  // One line under the label.
  description?: ReactNode;
  // Fields the switch controls, passed only while it's on. The row then becomes a card holding them.
  children?: ReactNode;
}

// Stateless settings switch with a label and description. Switch props and the ref pass through.
export function SettingsSwitchRow({ label, description, children, id, ...others }: SettingsSwitchRowProps) {
  const generatedId = useId();
  const switchId = id ?? generatedId;
  const labelId = `${switchId}-label`;
  const descriptionId = description ? `${switchId}-description` : undefined;
  const describedBy = [descriptionId, others["aria-describedby"]].filter(Boolean).join(" ") || undefined;
  const withCard = Children.toArray(children).length > 0;

  return (
    <div className={cx(classes.root, withCard && classes.card)} data-disabled={others.disabled || undefined}>
      <div className={classes.row}>
        {/* Clicking the text toggles the switch. aria-labelledby keeps the description out of its name. */}
        <label htmlFor={switchId} className={cx(classes.text, classes.switchText)}>
          <span id={labelId} className={classes.label}>
            {label}
          </span>
          {description && (
            <span id={descriptionId} className={classes.description}>
              {description}
            </span>
          )}
        </label>
        <div className={classes.control}>
          <Switch aria-labelledby={labelId} {...others} id={switchId} aria-describedby={describedBy} />
        </div>
      </div>
      {withCard && <div className={classes.dependent}>{children}</div>}
    </div>
  );
}
