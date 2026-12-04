import { Button } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";

type CalendarErrorFallbackProps = {
  title?: string;
  onRetry: () => void;
};

export function CalendarErrorFallback({ title, onRetry }: CalendarErrorFallbackProps) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={IconAlertTriangle}
      title={title ?? t("Failed to load calendar")}
      action={
        <Button variant="default" size="sm" mt="xs" onClick={onRetry}>
          {t("Try again")}
        </Button>
      }
    />
  );
}
