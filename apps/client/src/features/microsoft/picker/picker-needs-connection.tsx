import { Button } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { getOAuthAuthorizeUrl } from "@/features/integration/services/integration-service";
import { IconPlugConnected } from "@tabler/icons-react";
import { EmptyState } from "@/components/ui/empty-state";
import { M365NeedsConnection } from "@/features/microsoft/types/microsoft.types";

function startMicrosoftConnect(needsConnection: M365NeedsConnection, onError: (message: string) => void) {
  if (!needsConnection.integrationId) {
    onError("");
    return Promise.resolve();
  }
  return getOAuthAuthorizeUrl({
    integrationId: needsConnection.integrationId,
    returnPath: window.location.pathname,
  })
    .then((result) => {
      window.location.href = result.authorizationUrl;
    })
    .catch((error) => onError(error?.["response"]?.data?.message ?? ""));
}

export function MicrosoftConnectButton({ needsConnection }: { needsConnection: M365NeedsConnection }) {
  const { t } = useTranslation();
  const [connecting, setConnecting] = useState(false);

  const connect = () => {
    setConnecting(true);
    void startMicrosoftConnect(needsConnection, (message) => {
      setConnecting(false);
      notifications.show({ message: message || t("Failed to start OAuth connection"), color: "red" });
    });
  };

  return (
    <Button size="xs" loading={connecting} onClick={connect}>
      {t("Connect to {{name}} to preview", { name: needsConnection.integrationName ?? "Microsoft 365" })}
    </Button>
  );
}

export function PickerNeedsConnection({ needsConnection }: { needsConnection: M365NeedsConnection }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      compact
      icon={IconPlugConnected}
      title={t("Connect your Microsoft 365 account to browse SharePoint")}
      action={<MicrosoftConnectButton needsConnection={needsConnection} />}
    />
  );
}
