import {
  Text,
  UnstyledButton,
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
import { PageListIcon } from "@/components/common/page-list-icon";
import { IconFiles } from "@tabler/icons-react";
import { EmptyState } from "@/components/ui/empty-state.tsx";
import { getSpaceUrl } from "@/lib/config.ts";
import { useTranslation } from "react-i18next";
import { getInitialsColor } from "@/lib/get-initials-color.ts";
import { UserHoverCard } from "@/features/user/components/user-hover-card";
import rowClasses from "@/components/ui/clickable-table-row.module.css";
import classes from "./recent-changes.module.css";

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
                  <div className={classes.entry}>
                    <span className={classes.icon}>
                      <PageListIcon icon={page.icon} isBase={page.isBase} />
                    </span>
                    <UnstyledButton
                      className={rowClasses.link}
                      component={Link}
                      to={buildPageUrl(page?.space.slug, page.slugId, page.title)}
                      onMouseEnter={() => prefetchPage(page.id)}
                      onMouseLeave={cancelPagePrefetch}
                    >
                      <Text fw={500} size="sm" lineClamp={1}>
                        {getPageTitle(page.title, page.isBase, t)}
                      </Text>
                    </UnstyledButton>
                    {/* outside the link so clicks in the profile card never open the page */}
                    <Text
                      c="dimmed"
                      size="xs"
                      lineClamp={1}
                      className={classes.byline}
                    >
                      {page.lastUpdatedBy && (
                        <>
                          <UserHoverCard userId={page.lastUpdatedBy.id}>
                            <span>{page.lastUpdatedBy.name}</span>
                          </UserHoverCard>
                          {" · "}
                        </>
                      )}
                      {formattedDate(page.updatedAt)}
                    </Text>
                  </div>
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
