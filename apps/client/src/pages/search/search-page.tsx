import React, { useEffect, useState } from "react";
import {
  ActionIcon,
  Anchor,
  Badge,
  Box,
  Button,
  Center,
  Container,
  Divider,
  Group,
  Loader,
  Menu,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
  getDefaultZIndex,
} from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  IconBuilding,
  IconCheck,
  IconChevronDown,
  IconFile,
  IconFileDescription,
  IconSearch,
} from "@tabler/icons-react";
import DOMPurify from "dompurify";
import { buildPageUrl, getPageTitle } from "@/features/page/page.utils";
import { DocumentTitle } from "@/components/ui/document-title.tsx";
import Paginate from "@/components/common/paginate";
import { getPageIcon } from "@/lib";
import { useUnifiedSearch } from "@/features/search/hooks/use-unified-search";
import {
  useGetSpacesQuery,
  useUnlistedSpaceQuery,
} from "@/features/space/queries/space-query";
import { SpaceFilterMenu } from "@/features/space/components/space-filter-menu";
import { useHasFeature } from "@/ee/hooks/use-feature";
import { Feature } from "@/ee/features";
import {
  IAttachmentSearch,
  IPageBreadcrumb,
  IPageSearch,
} from "@/features/search/types/search.types";

const PAGE_SIZE = 25;
// the server rejects offsets above SEARCH_MAX_OFFSET (search.dto.ts)
const MAX_OFFSET = 200;
const LAST_PAGE = Math.floor(MAX_OFFSET / PAGE_SIZE) + 1;

export default function SearchPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const hasAttachmentIndexing = useHasFeature(Feature.ATTACHMENT_INDEXING);

  // the URL is the only source of truth: the spotlight links here while open
  const query = searchParams.get("q") ?? "";
  const selectedSpaceId = searchParams.get("spaceId");
  const contentType = searchParams.get("type") ?? "page";
  const requestedPage = Number.parseInt(searchParams.get("page") ?? "", 10);
  const currentPage =
    requestedPage > 1 ? Math.min(requestedPage, LAST_PAGE) : 1;

  const updateParams = (changes: Record<string, string | null>) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(changes)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        return next;
      },
      { replace: true },
    );
  };
  // a new query, space or type starts over from the first page
  const setSelectedSpaceId = (spaceId: string | null) =>
    updateParams({ spaceId, page: null });
  const setContentType = (type: string) =>
    updateParams({ type: type === "page" ? null : type, page: null });
  const setCurrentPage = (page: number) =>
    updateParams({ page: page > 1 ? String(page) : null });

  const [inputValue, setInputValue] = useState(query);
  const [debouncedInput] = useDebouncedValue(inputValue, 300);
  const [inputQuery, setInputQuery] = useState(query);

  // a query pushed to the URL from elsewhere replaces the typed one
  if (query !== inputQuery) {
    setInputQuery(query);
    setInputValue(query);
  }

  // runs only when the typed text settles, not when the URL changes
  useEffect(() => {
    if (debouncedInput === query) return;
    updateParams({ q: debouncedInput || null, page: null });
  }, [debouncedInput]);

  const { data: spacesData } = useGetSpacesQuery({ limit: 100 });
  const { data: unlistedSpace } = useUnlistedSpaceQuery(
    selectedSpaceId,
    spacesData?.items,
  );
  const selectedSpace =
    spacesData?.items?.find((s) => s.id === selectedSpaceId) ?? unlistedSpace;

  const offset = (currentPage - 1) * PAGE_SIZE;

  const {
    data: results,
    isLoading,
    isError,
  } = useUnifiedSearch(
    {
      query,
      spaceId: selectedSpaceId || undefined,
      contentType,
      limit: PAGE_SIZE,
      offset,
      includeBreadcrumbs: true,
    },
    !!query,
  );

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
  };

  const isAttachmentSearch =
    contentType === "attachment" && hasAttachmentIndexing;

  const contentTypeOptions = [
    { value: "page", label: t("Pages") },
    {
      value: "attachment",
      label: t("Attachments"),
      disabled: !hasAttachmentIndexing,
    },
  ];

  const hasMore =
    (results?.length || 0) === PAGE_SIZE && currentPage < LAST_PAGE;
  const hasPrev = currentPage > 1;

  return (
    <>
      <DocumentTitle title={query ? `${t("Search")}: ${query}` : t("Search")} />

      <Container size="800" pt="xl" pb="xl">
        <Title order={3} mb="lg">
          {t("Search")}
        </Title>

        {/* Search input */}
        <form onSubmit={handleSearch}>
          <TextInput
            size="md"
            leftSection={<IconSearch size={18} />}
            placeholder={t("Search...")}
            value={inputValue}
            onChange={(e) => setInputValue(e.currentTarget.value)}
            autoFocus
            mb="md"
          />
        </form>

        {/* Filters */}
        <Group mb="lg" gap="xs">
          {/* Space filter */}
          <SpaceFilterMenu
            value={selectedSpaceId}
            onChange={setSelectedSpaceId}
            position="bottom-start"
          >
            <Button
              variant="light"
              color="gray"
              size="sm"
              rightSection={<IconChevronDown size={14} />}
              leftSection={<IconBuilding size={16} />}
            >
              {selectedSpaceId
                ? `${t("Space")}: ${selectedSpace?.name || t("Unknown")}`
                : `${t("Space")}: ${t("All spaces")}`}
            </Button>
          </SpaceFilterMenu>

          {/* Type filter */}
          <Menu
            shadow="md"
            width={200}
            position="bottom-start"
            zIndex={getDefaultZIndex("popover")}
          >
            <Menu.Target>
              <Button
                variant="light"
                color="gray"
                size="sm"
                rightSection={<IconChevronDown size={14} />}
                leftSection={<IconFileDescription size={16} />}
              >
                {contentType === "page" ? t("Pages") : t("Attachments")}
              </Button>
            </Menu.Target>
            <Menu.Dropdown>
              {contentTypeOptions.map((opt) => (
                <Menu.Item
                  key={opt.value}
                  disabled={opt.disabled}
                  onClick={() => !opt.disabled && setContentType(opt.value)}
                >
                  <Group gap="xs">
                    <div style={{ flex: 1 }}>
                      <Text size="sm">{opt.label}</Text>
                      {opt.disabled && (
                        <Badge size="xs" mt={2}>
                          {t("Enterprise")}
                        </Badge>
                      )}
                    </div>
                    {contentType === opt.value && <IconCheck size={16} />}
                  </Group>
                </Menu.Item>
              ))}
            </Menu.Dropdown>
          </Menu>
        </Group>

        {/* Results */}
        {!query && (
          <Center py="xl">
            <Text c="dimmed">{t("Start typing to search...")}</Text>
          </Center>
        )}

        {query && isLoading && (
          <Center py="xl">
            <Loader size="sm" />
          </Center>
        )}

        {query && isError && (
          <Center py="xl">
            <Text c="dimmed">
              {t("Something went wrong. Please try again.")}
            </Text>
          </Center>
        )}

        {query && !isLoading && !isError && (results?.length || 0) === 0 && (
          <Center py="xl">
            <Text c="dimmed">{t("No results found...")}</Text>
          </Center>
        )}

        {(results?.length || 0) > 0 && (
          <Stack gap={0}>
            <Text size="sm" c="dimmed" mb="sm">
              {t('Results for "{{query}}"', { query })}
            </Text>

            {results!.map((result, i) =>
              isAttachmentSearch ? (
                <AttachmentResultCard
                  key={result.id}
                  result={result as IAttachmentSearch}
                  showDivider={i < results!.length - 1}
                />
              ) : (
                <PageResultCard
                  key={result.id}
                  result={result as IPageSearch}
                  showDivider={i < results!.length - 1}
                  showSpace={!selectedSpaceId}
                />
              ),
            )}
          </Stack>
        )}

        {/* Pagination, kept on an empty later page as the way back */}
        {query && !isLoading && !isError && (
          <Paginate
            hasPrevPage={hasPrev}
            hasNextPage={hasMore}
            onPrev={() => setCurrentPage(currentPage - 1)}
            onNext={() => setCurrentPage(currentPage + 1)}
          />
        )}
      </Container>
    </>
  );
}

function PageResultCard({
  result,
  showDivider,
  showSpace,
}: {
  result: IPageSearch;
  showDivider: boolean;
  showSpace: boolean;
}) {
  const { t } = useTranslation();
  const url = buildPageUrl(result.space.slug, result.slugId, result.title);

  return (
    <>
      {/* links can't nest, so only the title opens the page */}
      <Box py={12}>
        <Group gap="xs" mb={4} wrap="nowrap">
          <Box style={{ flexShrink: 0 }}>{getPageIcon(result.icon)}</Box>
          <Anchor
            component={Link}
            to={url}
            fw={600}
            size="md"
            c="inherit"
            style={{ flex: 1 }}
            lineClamp={1}
          >
            {getPageTitle(result.title, undefined, t)}
          </Anchor>
        </Group>

        <Group gap={4} mb={6} ml={24} wrap="nowrap" align="center">
          {showSpace && result.space?.name && (
            <Badge
              variant="light"
              size="xs"
              color="blue"
              style={{ flexShrink: 0 }}
            >
              {result.space.name}
            </Badge>
          )}
          {(result.breadcrumbs ?? []).map((crumb, i) => (
            <React.Fragment key={crumb.id}>
              <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
                /
              </Text>
              <Anchor
                component={Link}
                to={buildPageUrl(result.space.slug, crumb.slugId, crumb.title)}
                size="xs"
                c="dimmed"
                underline="hover"
                style={{ flexShrink: 0 }}
              >
                {crumb.icon
                  ? `${crumb.icon} ${getPageTitle(crumb.title, undefined, t)}`
                  : getPageTitle(crumb.title, undefined, t)}
              </Anchor>
            </React.Fragment>
          ))}
          <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
            ·
          </Text>
          <Text size="xs" c="dimmed" style={{ flexShrink: 0 }}>
            {t("Updated {{date}}", {
              date: new Date(result.updatedAt).toLocaleDateString(),
            })}
          </Text>
        </Group>

        {result.highlight && (
          <Text
            size="sm"
            c="dimmed"
            ml={24}
            lineClamp={3}
            dangerouslySetInnerHTML={{
              __html: DOMPurify.sanitize(result.highlight, {
                ALLOWED_TAGS: ["mark", "em", "strong", "b"],
                ALLOWED_ATTR: [],
              }),
            }}
          />
        )}
      </Box>
      {showDivider && <Divider />}
    </>
  );
}

function AttachmentResultCard({
  result,
  showDivider,
}: {
  result: IAttachmentSearch;
  showDivider: boolean;
}) {
  const { t } = useTranslation();
  const pageUrl = buildPageUrl(
    result.space.slug,
    result.page.slugId,
    result.page.title,
  );
  const downloadUrl = `/api/files/${result.id}/${result.fileName}`;

  return (
    <>
      {/* links can't nest, so only the title opens the page */}
      <Box py={12}>
        <Group gap="xs" mb={4} wrap="nowrap">
          <Box style={{ flexShrink: 0 }}>
            <IconFile size={18} />
          </Box>
          <Anchor
            component={Link}
            to={pageUrl}
            fw={600}
            size="md"
            c="inherit"
            style={{ flex: 1 }}
            lineClamp={1}
          >
            {result.fileName}
          </Anchor>
          <Tooltip label={t("Download attachment")} withArrow>
            <ActionIcon
              component="a"
              href={downloadUrl}
              target="_blank"
              rel="noreferrer"
              variant="subtle"
              color="gray"
            >
              <IconFile size={16} />
            </ActionIcon>
          </Tooltip>
        </Group>

        <Group gap="xs" mb={6} ml={24}>
          {result.space?.name && (
            <Badge variant="light" size="xs" color="blue">
              {result.space.name}
            </Badge>
          )}
          {result.page?.title && (
            <Badge variant="light" size="xs" color="gray">
              {result.page.title}
            </Badge>
          )}
          <Text size="xs" c="dimmed">
            {t("Updated {{date}}", {
              date: new Date(result.updatedAt).toLocaleDateString(),
            })}
          </Text>
        </Group>

        {result.highlight && (
          <Text
            size="sm"
            c="dimmed"
            ml={24}
            lineClamp={3}
            dangerouslySetInnerHTML={{
              __html: DOMPurify.sanitize(result.highlight, {
                ALLOWED_TAGS: ["mark", "em", "strong", "b"],
                ALLOWED_ATTR: [],
              }),
            }}
          />
        )}
      </Box>
      {showDivider && <Divider />}
    </>
  );
}
