import { useParams } from "react-router-dom";
import { Container, Title, Text, Stack } from "@mantine/core";
import { IconTable } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { BasePageView } from "@/ee/base/components/base-view";
import { BaseTableSkeleton } from "@/ee/base/components/base-table-skeleton";
import { EmptyState } from "@/components/ui/empty-state";
import { usePageQuery } from "@/features/page/queries/page-query";
import { usePageVisit } from "@/features/page/hooks/use-page-visit";
import { useGetSpaceBySlugQuery } from "@/features/space/queries/space-query";
import { getPageTitle } from "@/features/page/page.utils";
import { getBlockingError } from "@/lib/api-error";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";

export default function BasePage() {
  const { pageId } = useParams<{ pageId: string }>();
  const { t } = useTranslation();
  const hasBases = useHasFeature(Feature.BASES);
  const pageQuery = usePageQuery({ pageId });
  const { data: page, isLoading } = pageQuery;
  const isError = !!getBlockingError(pageQuery);
  const base = !isError && page?.isBase && !page.deletedAt ? page : undefined;
  const space = useGetSpaceBySlugQuery(base?.space?.slug);
  usePageVisit(pageId, base, space.isSuccess ? space.data : undefined);

  if (!pageId) {
    return (
      <Stack align="center" p="xl">
        <Text c="dimmed">No base ID provided</Text>
      </Stack>
    );
  }

  if (isLoading || page?.isImporting) return <BaseTableSkeleton />;
  if (isError || !page?.isBase) {
    return <EmptyState icon={IconTable} title={t("Failed to load base")} />;
  }

  const title = (
    <Title order={3} mb="xs">
      {page.icon ? `${page.icon} ` : ""}{getPageTitle(page.title, true, t)}
    </Title>
  );

  return (
    <Container
      fluid
      p="md"
      style={{
        height: "calc(100vh - 60px - var(--announcement-banners-height, 0px))",
        display: "flex",
        flexDirection: "column",
      }}
    >
      <BasePageView
        page={page}
        editable={hasBases && (page.permissions?.canEdit ?? false)}
        titleSlot={title}
        loadingTitleSlot={title}
      />
    </Container>
  );
}
