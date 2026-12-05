import { Badge } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { StatusPill } from "@/components/ui/status-pill";
import { ISiemDestination } from "@/ee/siem/types/siem.types";

export function DestinationStatusBadge({ destination }: { destination: ISiemDestination }) {
  const { t } = useTranslation();

  if (!destination.enabled) {
    return <StatusPill color="neutral">{t("Disabled")}</StatusPill>;
  }
  if (destination.status === "failing") {
    return <Badge color="red" variant="light">{t("Failing")}</Badge>;
  }
  return <StatusPill color="green">{t("Healthy")}</StatusPill>;
}
