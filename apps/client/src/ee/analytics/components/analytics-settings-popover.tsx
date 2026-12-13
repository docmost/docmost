import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActionIcon, Divider, Popover, Tooltip, getDefaultZIndex } from "@mantine/core";
import { useModals } from "@mantine/modals";
import { IconSettings } from "@tabler/icons-react";
import DisableAnalytics from "@/ee/analytics/components/disable-analytics";
import RestrictPageAnalytics from "@/ee/analytics/components/restrict-page-analytics";

export function AnalyticsSettingsPopover() {
  const { t } = useTranslation();
  const [opened, setOpened] = useState(false);
  const { modals: openModals } = useModals();

  return (
    <Popover
      opened={opened}
      onChange={setOpened}
      position="bottom-end"
      shadow="md"
      width={340}
      withArrow
      // Stays open under the switches' confirm dialogs so the result shows.
      closeOnClickOutside={openModals.length === 0}
      zIndex={getDefaultZIndex("modal") - 1}
    >
      <Popover.Target>
        <Tooltip label={t("Analytics settings")}>
          <ActionIcon
            variant="default"
            size="input-sm"
            aria-label={t("Analytics settings")}
            onClick={() => setOpened((o) => !o)}
          >
            <IconSettings size={16} />
          </ActionIcon>
        </Tooltip>
      </Popover.Target>
      <Popover.Dropdown>
        <DisableAnalytics />
        <Divider my="sm" />
        <RestrictPageAnalytics />
      </Popover.Dropdown>
    </Popover>
  );
}
