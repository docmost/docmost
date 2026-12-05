import { Paper } from "@mantine/core";
import classes from "./Paper.module.css";

// Bordered Papers become cards. Card and Dialog render Paper under this name and pass withBorder through; Modal and
// Drawer content never carry it. No default props or vars, which would reach every Paper Mantine renders.
export const layeredPaper = Paper.extend({
  classNames: (_theme, props) => (props.unstyled || !props.withBorder ? {} : { root: classes.card }),
});
