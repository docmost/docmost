import { ReactNode } from "react";
import { Button, Skeleton } from "@mantine/core";
import { IconAlertTriangle, IconSearch } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";
import { SearchInput } from "@/components/ui/search-input";
import classes from "./access-overview.module.css";

type AccessListProps = {
  query: string;
  onQueryChange: (value: string) => void;
  isSearching: boolean;
  searchPlaceholder: string;
  isPending: boolean;
  isError: boolean;
  refetch: () => void;
  isEmpty: boolean;
  emptyTitle: string;
  emptyDescription: string;
  hasNextPage: boolean;
  fetchNextPage: () => void;
  isFetchingNextPage: boolean;
  children: ReactNode;
};

export function AccessList({
  query,
  onQueryChange,
  isSearching,
  searchPlaceholder,
  isPending,
  isError,
  refetch,
  isEmpty,
  emptyTitle,
  emptyDescription,
  hasNextPage,
  fetchNextPage,
  isFetchingNextPage,
  children,
}: AccessListProps) {
  const { t } = useTranslation();

  return (
    <>
      <SearchInput
        mt="md"
        mb="sm"
        value={query}
        onChange={(event) => onQueryChange(event.currentTarget.value)}
        placeholder={searchPlaceholder}
        aria-label={searchPlaceholder}
      />
      {isPending ? (
        <div
          className={classes.list}
          role="status"
          aria-busy="true"
          aria-label={t("Loading...")}
        >
          {[110, 80, 100, 90].map((width) => (
            <div key={width} className={classes.row} aria-hidden="true">
              <Skeleton circle height={28} flex="none" />
              <Skeleton height={14} width={width} radius="xs" />
            </div>
          ))}
        </div>
      ) : isError ? (
        <EmptyState
          icon={IconAlertTriangle}
          title={t("Something went wrong")}
          action={
            <Button
              variant="default"
              size="sm"
              mt="xs"
              onClick={() => refetch()}
            >
              {t("Try again")}
            </Button>
          }
        />
      ) : isEmpty ? (
        <EmptyState
          icon={IconSearch}
          title={isSearching ? t("No results found") : emptyTitle}
          description={isSearching ? undefined : emptyDescription}
        />
      ) : (
        <>
          <div className={classes.list}>{children}</div>
          {hasNextPage && (
            <Button
              variant="subtle"
              fullWidth
              mt="sm"
              onClick={() => fetchNextPage()}
              loading={isFetchingNextPage}
            >
              {t("Load more")}
            </Button>
          )}
        </>
      )}
    </>
  );
}
