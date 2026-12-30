import { Center, Group, Text } from "@mantine/core";
import { Spotlight } from "@mantine/spotlight";
import { differenceInCalendarDays } from "date-fns";
import { useLayoutEffect } from "react";
import { useTranslation } from "react-i18next";
import { PageListIcon } from "@/components/common/page-list-icon";
import { buildPageUrl, getPageTitle } from "@/features/page/page.utils";
import { useRecentlyViewedPagesQuery } from "@/features/page/queries/page-query";
import type { IRecentlyViewedPage } from "@/features/page/types/page.types";
import { shortTimeAgo } from "@/lib/time";
import { searchSpotlightStore } from "../constants";
import { SearchResultLink } from "./search-result-item";
import classes from "./recently-viewed-pages.module.css";

export function RecentlyViewedPages({ spaceId }: { spaceId?: string }) {
  const { t } = useTranslation();
  const { data, isSuccess, isFetching, isPaused } = useRecentlyViewedPagesQuery();
  const visits = isSuccess && !isFetching && !isPaused ? data : undefined;

  // Mantine keeps the selected index even when filtering moves or removes the row.
  useLayoutEffect(() => {
    const { listId, selected } = searchSpotlightStore.getState();
    if (selected < 0) return;
    const actions = document
      .getElementById(listId)
      ?.querySelectorAll("[data-action]");
    const index = Array.from(actions ?? []).findIndex((row) =>
      row.hasAttribute("data-selected"),
    );
    if (index !== selected) {
      searchSpotlightStore.updateState((state) => ({ ...state, selected: index }));
    }
  }, [visits, spaceId]);

  if (isFetching) return null;

  const groups: { label: string; pages: IRecentlyViewedPage[] }[] = [
    { label: t("Today"), pages: [] },
    { label: t("Yesterday"), pages: [] },
    { label: t("Previous 7 days"), pages: [] },
    { label: t("Older"), pages: [] },
  ];
  const now = new Date();
  for (const page of visits ?? []) {
    if (spaceId && page.space.id !== spaceId) continue;
    const days = differenceInCalendarDays(now, new Date(page.visitedAt));
    const index = days <= 0 ? 0 : days === 1 ? 1 : days <= 7 ? 2 : 3;
    groups[index].pages.push(page);
  }

  const visibleGroups = groups.filter((group) => group.pages.length);
  if (!visibleGroups.length) {
    return <Spotlight.Empty>{t("Start typing to search...")}</Spotlight.Empty>;
  }

  return visibleGroups.map(({ label, pages }) => (
    <Spotlight.ActionsGroup
      key={label}
      className={classes.group}
      label={label}
      role="group"
      aria-label={label}
    >
      {pages.map((page) => (
        <SearchResultLink
          key={page.id}
          to={buildPageUrl(page.space.slug, page.slugId, page.title)}
          className={classes.page}
        >
          <Center w={18} style={{ flexShrink: 0 }}>
            <PageListIcon icon={page.icon} isBase={page.isBase} />
          </Center>
          <Group gap={6} wrap="nowrap" miw={0} flex={1}>
            <Text size="sm" fw={500} truncate>
              {getPageTitle(page.title, page.isBase, t)}
            </Text>
            {!spaceId && (
              <Text className={classes.space} c="dimmed" truncate>
                {page.space.name}
              </Text>
            )}
          </Group>
          <Text
            component="time"
            dateTime={page.visitedAt}
            className={classes.time}
            visibleFrom="sm"
            size="xs"
            c="dimmed"
            truncate
          >
            {t("Viewed {{time}}", {
              time: shortTimeAgo(new Date(page.visitedAt)),
            })}
          </Text>
        </SearchResultLink>
      ))}
    </Spotlight.ActionsGroup>
  ));
}
