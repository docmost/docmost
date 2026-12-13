import { useMemo, useState } from "react";
import { Button, Checkbox, CloseButton, Group, Text, UnstyledButton } from "@mantine/core";
import { useDebouncedValue, useIntersection } from "@mantine/hooks";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { IconChevronRight, IconFolder, IconRefresh, IconSearch } from "@tabler/icons-react";
import { STORAGE_SELECTION_LIMIT, type FolderView } from "@docmost/editor-ext";
import { useTranslation } from "react-i18next";
import { EmptyState } from "@/components/ui/empty-state";
import { FileGallery, FileTile } from "@/features/integration/components/file-gallery";
import { FileSortMenu } from "@/features/integration/components/folder-view";
import { SearchInput } from "@/components/ui/search-input";
import { fileTypeIcon } from "@/features/integration/utils/file-type-icon";
import type { StorageSession } from "./storage-access";
import {
  providerNames,
  storageApi,
  storageItemKey,
  storageProblem,
  type StorageItem,
} from "./storage-service";
import { useStoragePreview } from "./storage-preview";
import { FileListSkeleton, FolderPath } from "@/features/integration/components/file-browser";
import pickerClasses from "@/features/integration/components/file-picker.module.css";
import { StorageState } from "./storage-state";
import classes from "./storage.module.css";

type Choice = { selected: StorageItem[]; toggle: (item: StorageItem) => void };
type BrowserProps = {
  session: StorageSession;
  root?: StorageItem;
  view: FolderView;
  onFile: (item: StorageItem) => void;
  choice?: Choice;
};
type SortOrder = "provider" | "name" | "modified";

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const dateFormat = new Intl.DateTimeFormat(undefined, {
  year: "numeric",
  month: "short",
  day: "numeric",
});

function dateLabel(date?: string) {
  if (!date) return "";
  const parsed = Date.parse(date);
  return Number.isFinite(parsed) ? dateFormat.format(parsed) : "";
}

function Thumbnail({ item }: { item: StorageItem }) {
  const { ref, entry } = useIntersection<HTMLSpanElement>({ threshold: 0 });
  const [failed, setFailed] = useState(false);
  const visible = !failed && !!item.hasThumbnail && !!entry?.isIntersecting;
  const preview = useStoragePreview(item.provider, item.itemId, visible, true);
  return (
    <span ref={ref}>
      {preview.type === "image" ? (
        <img src={preview.url} alt="" onError={() => setFailed(true)} />
      ) : (
        fileTypeIcon({ ...item, size: 36 })
      )}
    </span>
  );
}

type ItemsProps = {
  rows: StorageItem[];
  open: (item: StorageItem) => void;
};

function FileList({ rows, choice, open }: ItemsProps & { choice?: Choice }) {
  const { t } = useTranslation();
  const selectedKeys = new Set(choice?.selected.map(storageItemKey));
  const atLimit = selectedKeys.size >= STORAGE_SELECTION_LIMIT;
  return (
    <>
      <div className={classes.columnHeader} data-picker={!!choice || undefined}>
        <span className={classes.name}>{t("Name")}</span>
        <span className={classes.modified}>{t("Last modified")}</span>
      </div>
      {rows.map((item) => {
        const key = storageItemKey(item);
        const selected = selectedKeys.has(key);
        const disabled = !selected && atLimit;
        const folder = item.kind === "folder";
        return (
          <div className={classes.row} key={key} data-selected={selected || undefined}>
            {choice && (
              <Checkbox
                checked={selected}
                disabled={disabled}
                aria-label={t("Select {{name}}", { name: item.name })}
                onChange={() => choice.toggle(item)}
              />
            )}
            <UnstyledButton
              className={classes.rowButton}
              title={item.name}
              aria-pressed={choice && !folder ? selected : undefined}
              disabled={!folder && disabled}
              onClick={() => open(item)}
            >
              {fileTypeIcon({ ...item, size: 20 })}
              <Text component="span" size="sm" truncate className={classes.name}>
                {item.name}
              </Text>
              <Text component="span" size="xs" c="dimmed" className={classes.modified}>
                {dateLabel(item.modifiedAt)}
              </Text>
              <span className={classes.trailing}>{folder && <IconChevronRight size={16} aria-hidden />}</span>
            </UnstyledButton>
          </div>
        );
      })}
    </>
  );
}

export function StorageBrowser({ root, session, onFile, view, choice }: BrowserProps) {
  const { t } = useTranslation();
  const client = useQueryClient();
  const [path, setPath] = useState<StorageItem[]>([]);
  const [input, setInput] = useState("");
  const [sort, setSort] = useState<SortOrder>("provider");
  const [debounced] = useDebouncedValue(input.trim(), 250);
  const query = input.trim() ? debounced : "";
  const searching = input.trim() !== query;
  const current = path.at(-1) ?? root;
  const folderId = current?.itemId;
  const provider = providerNames[session.provider];
  const searchLabel = t("Search {{name}}", { name: current?.name ?? provider });
  const navigate = (next: StorageItem[]) => {
    setPath(next);
    setInput("");
    setSort("provider");
  };
  const open = (item: StorageItem) => {
    if (item.kind === "folder") navigate([...path, item]);
    else onFile(item);
  };

  const queryKey = ["cloud-storage", session.key, "listing", folderId ?? null, query];
  const listing = useInfiniteQuery({
    queryKey,
    enabled: !searching,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => storageApi.page(session.provider, folderId, query, pageParam, signal),
    getNextPageParam: (page) => page.nextCursor || undefined,
    retry: false,
    gcTime: 0,
  });
  const rows = useMemo(() => {
    const items = new Map<string, StorageItem>();
    for (const page of listing.data?.pages ?? []) {
      for (const item of page.items) items.set(storageItemKey(item), item);
    }
    const result = Array.from(items.values());
    if (listing.hasNextPage || sort === "provider") return result;
    return result.sort((a, b) =>
      sort === "name"
        ? byName.compare(a.name, b.name)
        : (b.modifiedAt ?? "").localeCompare(a.modifiedAt ?? ""),
    );
  }, [listing.data, listing.hasNextPage, sort]);
  const problem = listing.isError ? storageProblem(listing.error) : null;
  const expired = listing.isFetchNextPageError && problem?.code === "bad_request";
  const hideRows =
    problem &&
    (!listing.isFetchNextPageError ||
      ["needs_connection", "forbidden", "not_found", "not_installed"].includes(problem.code));
  const loading = searching || listing.isPending;
  const canSort = !loading && !problem && !listing.hasNextPage && rows.length > 1;

  function contents() {
    if (loading) return <FileListSkeleton />;
    if (expired) {
      return (
        <EmptyState
          compact
          icon={IconRefresh}
          title={t("These results have expired. Refresh to continue.")}
          action={
            <Button
              size="xs"
              variant="default"
              onClick={() => void client.resetQueries({ queryKey, exact: true })}
            >
              {t("Refresh")}
            </Button>
          }
        />
      );
    }
    if (hideRows) {
      return (
        <StorageState provider={session.provider} problem={problem} retry={() => void listing.refetch()} />
      );
    }
    if (!rows.length && !listing.hasNextPage) {
      return (
        <EmptyState
          compact
          icon={query ? IconSearch : IconFolder}
          title={query ? t("No matching files or folders") : t("This folder is empty")}
        />
      );
    }
    return (
      <>
        {view === "gallery" ? (
          <FileGallery label={t("Contents of {{name}}", { name: current?.name ?? provider })}>
            {rows.map((item) => (
              <FileTile
                key={storageItemKey(item)}
                item={item}
                thumbnail={item.hasThumbnail ? <Thumbnail item={item} /> : undefined}
                onClick={() => open(item)}
              />
            ))}
          </FileGallery>
        ) : (
          <FileList rows={rows} open={open} choice={choice} />
        )}
        {listing.isFetchNextPageError ? (
          <StorageState
            provider={session.provider}
            problem={problem}
            retry={() => void listing.fetchNextPage()}
          />
        ) : (
          listing.hasNextPage && (
            <Group justify="center" p="xs">
              <Button
                size="xs"
                variant="subtle"
                color="gray"
                loading={listing.isFetchingNextPage}
                onClick={() => void listing.fetchNextPage()}
              >
                {t("Load more")}
              </Button>
            </Group>
          )
        )}
      </>
    );
  }

  return (
    <div className={classes.browser} data-picker={!!choice || undefined}>
      <div className={classes.browserTools}>
        <FolderPath
          names={[root?.name ?? provider, ...path.map((item) => item.name)]}
          onNavigate={(index) => navigate(path.slice(0, index))}
        />
        <Group gap={4} wrap="nowrap" className={classes.searchTools}>
          <SearchInput
            className={classes.search}
            aria-label={searchLabel}
            placeholder={searchLabel}
            value={input}
            maxLength={255}
            onChange={(event) => setInput(event.currentTarget.value)}
            rightSection={
              input && (
                <CloseButton
                  size="sm"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setInput("")}
                  aria-label={t("Clear search")}
                />
              )
            }
          />
          {canSort && (
            <FileSortMenu<SortOrder>
              value={sort}
              onChange={setSort}
              options={[
                { value: "provider", label: t("Default order") },
                { value: "name", label: t("Name") },
                { value: "modified", label: t("Last modified") },
              ]}
            />
          )}
        </Group>
      </div>
      <div
        className={choice ? pickerClasses.list : undefined}
        key={JSON.stringify([folderId, query])}
        aria-busy={loading}
      >
        {contents()}
      </div>
    </div>
  );
}
