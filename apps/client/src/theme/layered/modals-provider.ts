import type { ModalsProviderProps } from "@mantine/modals";
import classes from "./modals-provider.module.css";

// Spread on ModalsProvider: every manager modal's body gets the class that turns the confirm modal's trailing button
// group into the footer. A call's own classNames would replace these (shallow merge); no call passes any.
export const layeredModalsProviderProps = {
  modalProps: { classNames: { body: classes.body } },
} satisfies Partial<ModalsProviderProps>;
