import {
  Text,
  Anchor,
  Badge,
  Table,
  Button,
} from "@mantine/core";
import { Link } from "react-router-dom";
import PageListSkeleton from "@/components/ui/page-list-skeleton.tsx";
import { buildPageUrl, getPageTitle } from "@/features/page/page.utils.ts";
import { formattedDate } from "@/lib/time.ts";
import { useRecentChangesQuery } from "@/features/page/queries/page-query.ts";
import { usePagePrefetch } from "@/features/page/hooks/use-page-prefetch";
import { PageListEntry } from "@/components/common/page-list-entry";
import { IconFiles } from "@tabler/icons-react";
import { EmptyState } from "@/components/ui/empty-state.tsx";
import { getSpaceUrl, getUserProfileUrl } from "@/lib/config.ts";
import { useTranslation } from "react-i18next";
import { getInitialsColor } from "@/lib/get-initials-color.ts";
import { UserHoverCard } from "@/features/user/components/user-hover-card";
import rowClasses from "@/components/ui/clickable-table-row.module.css";

interface Props {
  spaceId?: string;
}

export default function RecentChanges({ spaceId }: Props) {
  const { t } = useTranslation();
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useRecentChangesQuery(spaceId);
  const { prefetch: prefetchPage, cancel: cancelPagePrefetch } =
    usePagePrefetch();
  const pages = data?.pages.flatMap((p) => p.items) ?? [];

  if (isLoading) {
    return <PageListSkeleton />;
  }

  if (isError) {
    return <Text>{t("Failed to fetch recent pages")}</Text>;
  }

  return pages.length > 0 ? (
    <>
      <Table.ScrollContainer minWidth={500}>
        <Table highlightOnHover>
          <Table.Tbody>
            {pages.map((page) => (
              <Table.Tr key={page.id} className={rowClasses.row}>
                <Table.Td>
                  <PageListEntry
                    to={buildPageUrl(page?.space.slug, page.slugId, page.title)}
                    title={getPageTitle(page.title, page.isBase, t)}
                    icon={page.icon}
                    isBase={page.isBase}
                    onMouseEnter={() => prefetchPage(page.id)}
                    onMouseLeave={cancelPagePrefetch}
                    meta={
                      <>
                        {page.lastUpdatedBy && (
                          <>
                            <UserHoverCard userId={page.lastUpdatedBy.id}>
                              <Anchor
                                component={Link}
                                to={getUserProfileUrl(page.lastUpdatedBy.id)}
                                inherit
                                c="dimmed"
                                underline="hover"
                                truncate
                                miw={0}
                                className={rowClasses.link}
                              >
                                {page.lastUpdatedBy.name}
                              </Anchor>
                            </UserHoverCard>
                            {" · "}
                          </>
                        )}
                        {formattedDate(page.updatedAt)}
                      </>
                    }
                  />
                </Table.Td>
                {!spaceId && (
                  <Table.Td>
                    <Badge
                      color={getInitialsColor(page?.space.name)}
                      variant="light"
                      component={Link}
                      to={getSpaceUrl(page?.space.slug)}
                      style={{ cursor: "pointer" }}
                    >
                      {page?.space.name}
                    </Badge>
                  </Table.Td>
                )}
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {hasNextPage && (
        <Button
          variant="subtle"
          fullWidth
          mt="sm"
          mb="xl"
          onClick={() => fetchNextPage()}
          loading={isFetchingNextPage}
        >
          {t("Load more")}
        </Button>
      )}
    </>
  ) : (
    <EmptyState
      icon={IconFiles}
      title={t("No pages yet")}
      description={t("Pages you create will show up here.")}
    />
  );
}
