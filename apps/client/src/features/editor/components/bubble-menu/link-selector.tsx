import { FC } from "react";
import { IconLink } from "@tabler/icons-react";
import { ActionIcon, Tooltip } from "@mantine/core";
import { useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import { showLinkMenuAtom } from "@/features/editor/atoms/editor-atoms";
import classes from "./bubble-menu.module.css";

export const LinkSelector: FC = () => {
  const { t } = useTranslation();
  const setShowLinkMenu = useSetAtom(showLinkMenuAtom);

  return (
    <Tooltip label={t("Add link")} withArrow withinPortal={false}>
      <ActionIcon
        variant="default"
        size="md"
        className={classes.control}
        aria-label={t("Add link")}
        onClick={() => setShowLinkMenu(true)}
      >
        <IconLink size={16} />
      </ActionIcon>
    </Tooltip>
  );
};
