import type { ReactNode } from "react";
import { Button, Tabs } from "@mantine/core";
import { IconAlertTriangle } from "@tabler/icons-react";
import type { UseQueryResult } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";

type ReportContentProps = {
  query: Pick<UseQueryResult, "data" | "isFetched" | "isFetching" | "refetch">;
  children: ReactNode;
};

export function ReportContent({ query, children }: ReportContentProps) {
  const { t } = useTranslation();
  // Keep the retry action mounted until the report loads.
  if (query.data !== undefined || !query.isFetched) return children;

  return (
    <div role="alert">
      <EmptyState
        compact
        icon={IconAlertTriangle}
        title={t("Could not load analytics")}
        action={
          <Button
            size="sm"
            variant="default"
            loading={query.isFetching}
            onClick={() => query.refetch()}
          >
            {t("Try again")}
          </Button>
        }
      />
    </div>
  );
}

export function ReportPanel({
  value,
  ...props
}: ReportContentProps & { value: string }) {
  return (
    <Tabs.Panel value={value} pt="md">
      <ReportContent {...props} />
    </Tabs.Panel>
  );
}
