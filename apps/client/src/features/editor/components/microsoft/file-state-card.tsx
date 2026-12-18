import { Button, Group } from "@mantine/core";
import { IconFileOff, IconFolder } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { MicrosoftFileItem } from "@docmost/editor-ext";
import { EmptyState } from "@/components/ui/empty-state";
import { microsoftApp } from "@/features/microsoft/utils/microsoft-app";
import type { M365NeedsConnection } from "@/features/microsoft/types/microsoft.types";
import { MicrosoftConnectButton } from "@/features/microsoft/picker/picker-needs-connection";

type Props = {
  item: MicrosoftFileItem;
  description: string;
  needsConnection?: M365NeedsConnection | null;
  kind?: "file" | "folder";
  onRetry?: () => void;
};

export function FileStateCard({ item, description, needsConnection, kind, onRetry }: Props) {
  const { t } = useTranslation();
  const folder = kind === "folder";
  return (
    <div role="status">
      <EmptyState
        compact
        icon={folder ? IconFolder : IconFileOff}
        title={folder ? item.name || item.webUrl : description}
        description={folder ? description : undefined}
        action={
          <Group gap="xs" justify="center">
            {needsConnection && <MicrosoftConnectButton needsConnection={needsConnection} />}
            {onRetry && (
              <Button size="xs" variant="default" onClick={onRetry}>
                {t("Try again")}
              </Button>
            )}
            {item.webUrl && (
              <Button
                component="a"
                variant="default"
                size="xs"
                href={item.webUrl}
                target="_blank"
                rel="noopener"
              >
                {t("Open in {{app}}", { app: microsoftApp(item.webUrl) })}
              </Button>
            )}
          </Group>
        }
      />
    </div>
  );
}
