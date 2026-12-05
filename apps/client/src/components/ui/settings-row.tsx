import { Children, useId, type ReactNode } from "react";
import { Switch, type SwitchProps } from "@mantine/core";
import cx from "clsx";
import classes from "./settings-row.module.css";

export interface SettingsRowProps extends Omit<SwitchProps, "label" | "description" | "children"> {
  label: ReactNode;
  // One line under the label.
  description?: ReactNode;
  // Fields the switch controls; pass them only while it is on, and the row becomes a card above them.
  children?: ReactNode;
}

// A settings switch with its label and description on the left. Owns no state; every Switch prop and the ref pass through.
export function SettingsRow({ label, description, children, id, ...others }: SettingsRowProps) {
  const generatedId = useId();
  const switchId = id ?? generatedId;
  const labelId = `${switchId}-label`;
  const descriptionId = description ? `${switchId}-description` : undefined;
  const describedBy = [descriptionId, others["aria-describedby"]].filter(Boolean).join(" ") || undefined;
  const withCard = Children.toArray(children).length > 0;

  return (
    <div className={cx(classes.root, withCard && classes.card)} data-disabled={others.disabled || undefined}>
      <div className={classes.row}>
        {/* Clicking the text toggles the switch; aria-labelledby keeps the description out of its name. */}
        <label htmlFor={switchId} className={classes.text}>
          <span id={labelId} className={classes.label}>
            {label}
          </span>
          {description && (
            <span id={descriptionId} className={classes.description}>
              {description}
            </span>
          )}
        </label>
        <Switch aria-labelledby={labelId} {...others} id={switchId} aria-describedby={describedBy} />
      </div>
      {withCard && <div className={classes.dependent}>{children}</div>}
    </div>
  );
}
