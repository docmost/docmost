import {
  Text,
  Group,
  Badge,
  Table,
  Container,
  Title,
  Button,
} from "@mantine/core";
import { Link } from "react-router-dom";
import { buildPageUrl, getPageTitle } from "@/features/page/page.utils";
import { formattedDate } from "@/lib/time";
import { useFavoritesQuery } from "@/features/favorite/queries/favorite-query";
import { IconStar } from "@tabler/icons-react";
import { PageListEntry } from "@/components/common/page-list-entry";
import { EmptyState } from "@/components/ui/empty-state";
import { Tag } from "@/components/ui/tag";
import { getSpaceUrl } from "@/lib/config";
import { useTranslation } from "react-i18next";
import { getInitialsColor } from "@/lib/get-initials-color";
import PageListSkeleton from "@/components/ui/page-list-skeleton";
import rowClasses from "@/components/ui/clickable-table-row.module.css";

export default function FavoritesPage() {
  const { t } = useTranslation();
  const { data, isLoading, isError, hasNextPage, fetchNextPage, isFetchingNextPage } = useFavoritesQuery("page");
  const favorites = data?.pages.flatMap((p) => p.items) ?? [];

  if (isLoading) {
    return (
      <Container size={800} py="xl">
        <Title order={3} mb="lg">
          {t("Favorites")}
        </Title>
        <PageListSkeleton />
      </Container>
    );
  }

  if (isError) {
    return (
      <Container size={800} py="xl">
        <Title order={3} mb="lg">
          {t("Favorites")}
        </Title>
        <Text>{t("Failed to fetch favorite pages")}</Text>
      </Container>
    );
  }

  return (
    <Container size={800} py="xl">
      <Title order={1} size="h3" mb="lg">
        {t("Favorites")}
      </Title>
      {favorites.length > 0 ? (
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
                          title={getPageTitle(
                            fav.page.title,
                            fav.page.isBase,
                            t,
                          )}
                          icon={fav.page.icon}
                          isBase={fav.page.isBase}
                          meta={t("Starred {{time}}", {
                            time: formattedDate(new Date(fav.createdAt)),
                          })}
                        />
                      </Table.Td>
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
          title={t("No favorite pages")}
          description={t("Pages you favorite will show up here.")}
        />
      )}
    </Container>
  );
}
