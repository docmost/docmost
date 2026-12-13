import { Button, Stack, Tabs, Text, UnstyledButton } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { IconChevronRight, IconFolders } from "@tabler/icons-react";
import { EmptyState } from "@/components/ui/empty-state";
import { FileListSkeleton, FolderPath } from "@/features/integration/components/file-browser";
import { FilePickerDialog } from "@/features/integration/components/file-picker-dialog";
import { getIntegrationIcon } from "@/features/integration/components/integration-icons";
import pickerClasses from "@/features/integration/components/file-picker.module.css";
import { notifications } from "@mantine/notifications";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { M365Drive, M365Item, M365Page, M365Site } from "@/features/microsoft/types/microsoft.types";
import {
  useM365Children,
  useM365Drives,
  useM365Search,
  useM365Sites,
} from "@/features/microsoft/queries/microsoft-query";
import { listMicrosoftChildren } from "@/features/microsoft/services/microsoft-service";
import { M365RequestState } from "@/features/microsoft/hooks/use-m365-request";
import { getApiErrorMessage } from "@/lib/api-error";
import { SearchInput } from "@/components/ui/search-input";
import { PickerItemList, itemKey } from "./picker-item-list";
import { PickerNeedsConnection } from "./picker-needs-connection";
import classes from "./picker.module.css";
import type { FileInsertMode } from "@/features/integration/types/integration.types";

type PickerTab = "search" | "sites" | "onedrive";

type Browse = {
  driveId: string;
  crumbs: { itemId: string | null; name: string }[];
};

export type MicrosoftPickerModalProps = {
  onClose: () => void;
  onSelect: (items: M365Item[], mode: FileInsertMode) => void;
  multiple?: boolean;
};

function failedToLoad(state: M365RequestState<unknown>["state"]): boolean {
  return state !== "loaded" && state !== "loading";
}

function needsConnectionOf(...states: M365RequestState<unknown>[]) {
  for (const state of states) {
    if (state.state === "needsConnection") return state.needsConnection;
  }
  return null;
}

function oneDriveRoot(name: string): Browse {
  return { driveId: "me", crumbs: [{ itemId: null, name }] };
}

export function MicrosoftPickerModal({ onClose, onSelect, multiple = true }: MicrosoftPickerModalProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<PickerTab>("onedrive");
  const [query, setQuery] = useState("");
  const [debouncedQuery] = useDebouncedValue(query.trim(), 300);
  const [site, setSite] = useState<M365Site | null>(null);
  const [browse, setBrowse] = useState<Browse | null>(() => oneDriveRoot(t("My OneDrive")));
  const [extra, setExtra] = useState<M365Page<M365Item>>();
  const [loadingMore, setLoadingMore] = useState(false);
  const pendingPage = useRef<Browse | null>(null);
  const [selected, setSelected] = useState<Map<string, M365Item>>(new Map());
  const [mode, setMode] = useState<FileInsertMode>("embed");

  const selectTab = (value: string | null) => {
    if (!value) return;
    const next = value as PickerTab;
    setTab(next);
    setQuery("");
    setSite(null);
    setBrowse(next === "onedrive" ? oneDriveRoot(t("My OneDrive")) : null);
  };

  useEffect(() => {
    setExtra(undefined);
    setLoadingMore(false);
    return () => {
      pendingPage.current = null;
    };
  }, [browse]);

  const currentFolder = browse ? browse.crumbs[browse.crumbs.length - 1] : null;
  const browsing = Boolean(browse);

  const search = useM365Search(debouncedQuery, tab === "search" && !browse);
  const sites = useM365Sites(debouncedQuery, tab === "sites" && !site);
  const drives = useM365Drives(site?.siteId ?? null, tab === "sites" && Boolean(site) && !browse);
  const children = useM365Children(
    browse?.driveId ?? null,
    currentFolder?.itemId ?? null,
    undefined,
    browsing,
  );

  const needsConnection = needsConnectionOf(search, sites, drives, children);

  const openFolder = (item: M365Item) => {
    setBrowse((current) => ({
      driveId: item.driveId,
      crumbs: [
        ...(current?.driveId === item.driveId
          ? current.crumbs
          : current
            ? [{ itemId: null, name: t("Files") }]
            : []),
        { itemId: item.itemId, name: item.name },
      ],
    }));
  };

  const openDrive = (drive: M365Drive) => {
    setBrowse({ driveId: drive.driveId, crumbs: [{ itemId: null, name: drive.name }] });
  };

  const toggle = (item: M365Item) => {
    setSelected((current) => {
      const next = new Map(multiple ? current : []);
      const key = itemKey(item);
      if (current.has(key)) next.delete(key);
      else next.set(key, item);
      return next;
    });
  };

  const firstPageToken = children.state === "loaded" ? children.data.nextPageToken : undefined;
  const effectiveToken = extra ? extra.nextPageToken : firstPageToken;

  const loadMore = async () => {
    if (!browse || !effectiveToken || pendingPage.current) return;
    pendingPage.current = browse;
    setLoadingMore(true);
    try {
      const page = await listMicrosoftChildren({
        driveId: browse.driveId,
        itemId: currentFolder?.itemId ?? undefined,
        pageToken: effectiveToken,
      });
      // A response can arrive after navigating to a different library.
      if (pendingPage.current !== browse) return;
      setExtra((current) => ({
        items: [...(current?.items ?? []), ...page.items],
        nextPageToken: page.nextPageToken,
      }));
    } catch (error) {
      if (pendingPage.current !== browse) return;
      notifications.show({
        message: getApiErrorMessage(error, t("Failed to load more files")),
        color: "red",
      });
    } finally {
      if (pendingPage.current === browse) {
        pendingPage.current = null;
        setLoadingMore(false);
      }
    }
  };

  const locations =
    tab === "sites"
      ? [t("Sites"), ...(site ? [site.name] : [])]
      : tab === "search" && browse
        ? [t("Search")]
        : [];
  const crumbs = [...locations, ...(browse?.crumbs.map((crumb) => crumb.name) ?? [])];

  const navigateCrumb = (index: number) => {
    if (index < locations.length) {
      if (index === 0) setSite(null);
      setBrowse(null);
      return;
    }
    const depth = index - locations.length + 1;
    setBrowse((current) => (current ? { ...current, crumbs: current.crumbs.slice(0, depth) } : current));
  };

  const listState = browse ? children : search;

  const items: M365Item[] = browse
    ? children.state === "loaded"
      ? [...children.data.items, ...(extra?.items ?? [])]
      : []
    : tab === "search" && search.state === "loaded"
      ? search.data
      : [];

  const selectedKeys = useMemo(() => new Set(selected.keys()), [selected]);

  const searchIdle = tab === "search" && !browse && debouncedQuery.length < 2;

  const emptyLabel = browse
    ? t("This folder is empty")
    : searchIdle
      ? t("Type at least two characters to search")
      : t("No files found");

  const showSearchBox = (tab === "search" && !browse) || (tab === "sites" && !site);

  const body = needsConnection ? (
    <PickerNeedsConnection needsConnection={needsConnection} />
  ) : (
    <Stack gap="sm" flex={1} mih={0}>
      {showSearchBox && (
        <SearchInput
          value={query}
          onChange={(event) => setQuery(event.currentTarget.value)}
          placeholder={tab === "sites" ? t("Search sites") : t("Search files")}
          aria-label={tab === "sites" ? t("Search sites") : t("Search files")}
          data-autofocus
        />
      )}
      {crumbs.length > 0 && (
        <div>
          <FolderPath names={crumbs} onNavigate={navigateCrumb} />
        </div>
      )}
      {tab === "sites" && !site ? (
        <LocationList
          state={sites.state}
          empty={t("No sites found")}
          error={t("Could not load sites")}
          entries={
            sites.state === "loaded"
              ? sites.data.map((entry) => ({
                  key: entry.siteId,
                  name: entry.name,
                  url: entry.webUrl,
                  open: () => setSite(entry),
                }))
              : []
          }
        />
      ) : tab === "sites" && !browse ? (
        <LocationList
          state={drives.state}
          empty={t("No document libraries found")}
          error={t("Could not load document libraries")}
          entries={
            drives.state === "loaded"
              ? drives.data.map((drive) => ({
                  key: drive.driveId,
                  name: drive.name,
                  open: () => openDrive(drive),
                }))
              : []
          }
        />
      ) : (
        <PickerItemList
          items={searchIdle ? [] : items}
          loading={!searchIdle && listState.state === "loading"}
          selectedKeys={selectedKeys}
          multiple={multiple}
          emptyLabel={!searchIdle && failedToLoad(listState.state) ? t("Could not load files") : emptyLabel}
          onToggle={toggle}
          onOpenFolder={openFolder}
        />
      )}
      {browse && effectiveToken && (
        <Button variant="subtle" size="xs" loading={loadingMore} onClick={loadMore}>
          {t("Load more")}
        </Button>
      )}
    </Stack>
  );

  return (
    <FilePickerDialog
      opened
      title={t("Choose a SharePoint file")}
      icon={getIntegrationIcon("microsoft_365", 24)}
      selected={
        needsConnection
          ? []
          : Array.from(selected, ([key, item]) => ({
              key,
              name: item.name,
              remove: () => toggle(item),
            }))
      }
      mode={mode}
      onModeChange={setMode}
      onClose={onClose}
      onInsert={() => onSelect(Array.from(selected.values()), mode)}
    >
      <Tabs value={tab} onChange={selectTab} mb="sm">
        <Tabs.List style={{ flexWrap: "nowrap", overflowX: "auto" }}>
          <Tabs.Tab value="onedrive">{t("My OneDrive")}</Tabs.Tab>
          <Tabs.Tab value="search">{t("Search")}</Tabs.Tab>
          <Tabs.Tab value="sites">{t("Sites")}</Tabs.Tab>
        </Tabs.List>
      </Tabs>
      {body}
    </FilePickerDialog>
  );
}

type LocationListProps = {
  state: M365RequestState<unknown>["state"];
  empty: string;
  error: string;
  entries: { key: string; name: string; url?: string; open: () => void }[];
};

function LocationList({ state, entries, empty, error }: LocationListProps) {
  return (
    <div className={pickerClasses.list} aria-busy={state === "loading"}>
      {state === "loading" ? (
        <FileListSkeleton />
      ) : !entries.length ? (
        <EmptyState compact icon={IconFolders} title={failedToLoad(state) ? error : empty} />
      ) : (
        entries.map(({ key, name, url, open }) => (
          <UnstyledButton key={key} className={classes.row} onClick={open}>
            <span className={classes.rowMain}>
              <Text component="span" display="block" size="sm" fw={500} truncate>
                {name}
              </Text>
              {url && (
                <Text component="span" display="block" size="xs" c="dimmed" truncate>
                  {url}
                </Text>
              )}
            </span>
            <IconChevronRight size={16} aria-hidden />
          </UnstyledButton>
        ))
      )}
    </div>
  );
}
