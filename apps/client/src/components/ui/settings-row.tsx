import type { ReactNode } from "react";
import classes from "./settings-row.module.css";

export type SettingsRowProps = {
  label: ReactNode;
  description?: ReactNode;
  // The control beside the text: a switch, select, button or input. Without one, the row is only the text.
  children?: ReactNode;
};

export function SettingsRow({ label, description, children }: SettingsRowProps) {
  return (
    <div className={classes.row}>
      <div className={classes.text}>
        <div className={classes.label}>{label}</div>
        {description && <div className={classes.description}>{description}</div>}
      </div>
      {children && <div className={classes.control}>{children}</div>}
    </div>
  );
}

// Settings that only apply while the row above is on, indented under it with their dividers.
export function SettingsDependents({ children }: { children: ReactNode }) {
  return <div className={classes.dependents}>{children}</div>;
}
