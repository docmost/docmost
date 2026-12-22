import {
  Text,
  Group,
  Badge,
  Table,
  Button,
} from "@mantine/core";
import { Link } from "react-router-dom";
import PageListSkeleton from "@/components/ui/page-list-skeleton";
import { buildPageUrl, getPageTitle } from "@/features/page/page.utils";
import { formattedDate } from "@/lib/time";
import { useFavoritesQuery } from "@/features/favorite/queries/favorite-query";
import { usePagePrefetch } from "@/features/page/hooks/use-page-prefetch";
import { PageListEntry } from "@/components/common/page-list-entry";
import { IconStar } from "@tabler/icons-react";
import { EmptyState } from "@/components/ui/empty-state";
import { Tag } from "@/components/ui/tag";
import { getSpaceUrl } from "@/lib/config";
import { useTranslation } from "react-i18next";
import { getInitialsColor } from "@/lib/get-initials-color";
import rowClasses from "@/components/ui/clickable-table-row.module.css";

interface Props {
  spaceId?: string;
}

export default function FavoritesPages({ spaceId }: Props) {
  const { t } = useTranslation();
  const {
    data,
    isLoading,
    isError,
    hasNextPage,
    fetchNextPage,
    isFetchingNextPage,
  } = useFavoritesQuery("page", spaceId);
  const { prefetch: prefetchPage, cancel: cancelPagePrefetch } =
    usePagePrefetch();

  const favorites = data?.pages.flatMap((p) => p.items) ?? [];

  if (isLoading) {
    return <PageListSkeleton />;
  }

  if (isError) {
    return <Text>{t("Failed to fetch starred pages")}</Text>;
  }

  return favorites.length > 0 ? (
    <>
      <Table.ScrollContainer minWidth={500}>
        <Table highlightOnHover>
          <Table.Tbody>
            {favorites.map((fav) =>
              fav.page ? (
                <Table.Tr key={fav.id} className={rowClasses.row}>
                  <Table.Td>
                    <PageListEntry
                      to={buildPageUrl(
                        fav.space?.slug,
                        fav.page.slugId,
                        fav.page.title,
                      )}
                      title={getPageTitle(fav.page.title, fav.page.isBase, t)}
                      icon={fav.page.icon}
                      isBase={fav.page.isBase}
                      onMouseEnter={() => prefetchPage(fav.page.id)}
                      onMouseLeave={cancelPagePrefetch}
                      meta={t("Starred {{time}}", {
                        time: formattedDate(new Date(fav.createdAt)),
                      })}
                    />
                  </Table.Td>
                  {!spaceId && (
                    <Table.Td>
                      {fav.space && (
                        <Group gap="xs" wrap="nowrap">
                          <Badge
                            color={getInitialsColor(fav.space.name)}
                            variant="light"
                            component={Link}
                            to={getSpaceUrl(fav.space.slug)}
                            style={{ cursor: "pointer" }}
                          >
                            {fav.space.name}
                          </Badge>
                          {fav.space.archivedAt && (
                            <Tag>{t("Archived")}</Tag>
                          )}
                        </Group>
                      )}
                    </Table.Td>
                  )}
                </Table.Tr>
              ) : null,
            )}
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
      icon={IconStar}
      title={t("No favorites yet")}
      description={t("Pages you star will show up here.")}
    />
  );
}
