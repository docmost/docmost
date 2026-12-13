import { useState } from "react";
import { Button } from "@mantine/core";
import { EmptyState } from "@/components/ui/empty-state";
import { notifications } from "@mantine/notifications";
import { IconFolderOff, IconLock, IconPlugConnected } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type { CloudStorageProvider } from "@docmost/editor-ext";
import { getOAuthAuthorizeUrl } from "@/features/integration/services/integration-service";
import { providerNames, type StorageProblem } from "./storage-service";

export function StorageState({
  provider,
  problem,
  retry,
}: {
  provider: CloudStorageProvider;
  problem: StorageProblem;
  retry?: () => void;
}) {
  const { t } = useTranslation();
  const [connecting, setConnecting] = useState(false);
  const app = providerNames[provider];
  const connect = async () => {
    if (!problem.integrationId) return;
    setConnecting(true);
    try {
      const { authorizationUrl } = await getOAuthAuthorizeUrl({
        integrationId: problem.integrationId,
        returnPath: window.location.pathname,
      });
      window.location.assign(authorizationUrl);
    } catch {
      setConnecting(false);
      notifications.show({ message: t("Failed to start OAuth connection"), color: "red" });
    }
  };
  const descriptions: Record<string, string> = {
    needs_connection: t("Connect your {{app}} account to view these files", { app }),
    forbidden: t("You do not have access to this item in {{app}}", { app }),
    not_found: t("This item was moved or deleted"),
    not_installed: t("{{app}} is unavailable in this workspace", { app }),
    rate_limited: t("{{app}} is receiving too many requests. Try again shortly.", { app }),
  };
  const Icon =
    problem.code === "needs_connection"
      ? IconPlugConnected
      : problem.code === "forbidden"
        ? IconLock
        : IconFolderOff;
  const action =
    problem.code === "needs_connection" && problem.integrationId ? (
      <Button size="xs" loading={connecting} onClick={connect}>
        {t("Connect to {{name}}", { name: app })}
      </Button>
    ) : retry && problem.code !== "not_installed" ? (
      <Button size="xs" variant="default" onClick={retry}>
        {t("Retry")}
      </Button>
    ) : null;

  return (
    <div role="status">
      <EmptyState
        compact
        icon={Icon}
        title={descriptions[problem.code] ?? t("Could not load files from {{app}}", { app })}
        action={action}
      />
    </div>
  );
}
