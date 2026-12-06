import type { ModalsProviderProps } from "@mantine/modals";
import classes from "./modals-provider.module.css";

// Spread on ModalsProvider so the confirm modal's buttons become the footer.
// A modal call's own classNames would replace these.
export const layeredModalsProviderProps = {
  modalProps: { classNames: { body: classes.body } },
} satisfies Partial<ModalsProviderProps>;
