import { useState } from "react";
import { ActionIcon, Button, Checkbox, Group, Menu, Stack, Text, TextInput, UnstyledButton } from "@mantine/core";
import { useDebouncedValue, useIntersection } from "@mantine/hooks";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { IconArrowsSort, IconCheck, IconChevronRight, IconDots, IconFolder, IconSearch, IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { fileTypeIcon } from "@/features/microsoft/utils/file-type-icon";
import { formatBytes } from "@/lib/utils";
import type { StorageSession } from "./storage-access";
import { providerNames, storageApi, storageProblem, type StorageItem } from "./storage-service";
import { useStoragePreview } from "./storage-preview";
import { StorageSkeleton, StorageState } from "./storage-state";
import classes from "./storage.module.css";

type Choice = { selected: StorageItem[]; toggle: (item: StorageItem) => void };
type BrowserProps = {
  session: StorageSession;
  root?: StorageItem;
  view: "list" | "gallery";
  onFile: (item: StorageItem) => void;
  choice?: Choice;
};
function Thumbnail({ item }: { item: StorageItem }) {
  const { ref, entry } = useIntersection<HTMLDivElement>({ threshold: 0 });
  const [failed, setFailed] = useState(false);
  const visible = !failed && !!item.hasThumbnail && !!entry?.isIntersecting;
  const preview = useStoragePreview(item.provider, item.itemId, visible, true);
  return (
    <div className={classes.tileImage} ref={ref}>
      {preview.type === "image"
        ? <img src={preview.url} alt="" onError={() => setFailed(true)}/>
        : fileTypeIcon({ ...item, size: 36 })}
    </div>
  );
}

function dateLabel(date?: string) {
  if (!date) return "";
  const parsed = new Date(date);
  return Number.isFinite(parsed.getTime()) ? parsed.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" }) : "";
}
const itemKey = (item: StorageItem) => item.kind + ":" + item.itemId;

function FolderContents({ session, folderId, query, view, choice, open }: BrowserProps & {
  folderId?: string; query: string; open: (item: StorageItem) => void;
}) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<"provider" | "name" | "modified">("provider");
  const client = useQueryClient();
  const queryKey = ["cloud-storage", session.key, "listing", folderId ?? null, query];
  const listing = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => storageApi.page(session.provider, folderId, query, pageParam, signal),
    getNextPageParam: page => page.nextCursor || undefined,
    retry: false, gcTime: 0,
  });
  if (listing.isPending) return <StorageSkeleton/>;
  if (listing.isError) {
    const problem = storageProblem(listing.error);
    if (listing.isFetchNextPageError && problem.code === "bad_request") {
      return (
        <Stack align="center" gap="xs" py="lg" role="status">
          <Text size="sm" c="dimmed">{t("These results have expired. Refresh to continue.")}</Text>
          <Button size="compact-xs" variant="default" onClick={() => void client.resetQueries({queryKey, exact:true})}>
            {t("Refresh")}
          </Button>
        </Stack>
      );
    }
    if (!listing.isFetchNextPageError || ["needs_connection","forbidden","not_found","not_installed"].includes(problem.code))
      return <StorageState provider={session.provider} problem={problem} retry={() => void listing.refetch()}/>;
  }
  const pages = listing.data?.pages ?? [];
  const rows = Array.from(new Map(pages.flatMap(page => page.items).map(item => [itemKey(item), item])).values());
  if (sort !== "provider" && !listing.hasNextPage) rows.sort((a,b) =>
    sort === "name" ? a.name.localeCompare(b.name, undefined, {numeric:true}) : (b.modifiedAt ?? "").localeCompare(a.modifiedAt ?? ""));
  const sortNames = { provider: t("Default order"), name: t("Name"), modified: t("Last modified") };
  const empty = !rows.length && !listing.hasNextPage;
  return <>
    {empty && <Stack align="center" gap="xs" py="xl" c="dimmed">
      {query ? <IconSearch size={26} stroke={1.4}/> : <IconFolder size={28} stroke={1.4}/>}
      <Text size="sm">{query ? t("No matching files or folders") : t("This folder is empty")}</Text>
    </Stack>}
    {!empty && <>
      <div className={classes.columnHeader}>
        <span>{t("Name")}</span>
        {view === "list" && <span className={classes.modified}>{t("Last modified")}</span>}
        {!listing.hasNextPage && rows.length > 1 && <Menu position="bottom-end" withinPortal>
          <Menu.Target><ActionIcon size="sm" color="gray" variant="subtle" aria-label={t("Sort files")}><IconArrowsSort size={15}/></ActionIcon></Menu.Target>
          <Menu.Dropdown>{(["provider","name","modified"] as const).map(value => <Menu.Item key={value}
            rightSection={sort === value && <IconCheck size={14}/>} onClick={() => setSort(value)}>{sortNames[value]}</Menu.Item>)}</Menu.Dropdown>
        </Menu>}
      </div>
      <div className={view === "gallery" ? classes.gallery : classes.rows}>
        {rows.map(item => {
          const selected = choice?.selected.some(other => itemKey(other) === itemKey(item));
          if (view === "gallery") return <UnstyledButton key={itemKey(item)} className={classes.tile} onClick={() => open(item)}>
            <Thumbnail item={item}/><span className={classes.tileDetails}><Text component="span" size="sm" fw={500} truncate>{item.name}</Text>
              <Text component="span" size="xs" c="dimmed">{item.kind === "folder" ? t("Folder") : item.size != null ? formatBytes(item.size) : t("File")}</Text></span>
          </UnstyledButton>;
          return <div className={classes.row} key={itemKey(item)} data-selected={selected || undefined}>
            {choice && <Checkbox size="xs" color="gray" checked={!!selected}
              disabled={!selected && choice.selected.length >= 100}
              aria-label={t("Select {{name}}", { name: item.name })} onChange={() => choice.toggle(item)}/>}
            <UnstyledButton className={classes.rowButton} onClick={() => open(item)}>
              {fileTypeIcon({ ...item, size: 21 })}
              <Text component="span" size="sm" truncate className={classes.name}>{item.name}</Text>
              <Text component="span" size="xs" c="dimmed" className={classes.modified}>{dateLabel(item.modifiedAt)}</Text>
              {item.kind === "folder" ? <IconChevronRight size={14}/> : <span className={classes.trailing}/>}
            </UnstyledButton>
          </div>;
        })}
      </div>
    </>}
    {listing.isFetchNextPageError && <StorageState provider={session.provider} problem={storageProblem(listing.error)} retry={() => void listing.fetchNextPage()}/>}
    {listing.hasNextPage && !listing.isFetchNextPageError && <Group justify="center" p="xs">
      <Button size="compact-xs" variant="subtle" color="gray" loading={listing.isFetchingNextPage} onClick={() => void listing.fetchNextPage()}>{t("Load more")}</Button>
    </Group>}
  </>;
}

export function StorageBrowser(props: BrowserProps) {
  const { t } = useTranslation();
  const { root, session, onFile } = props;
  const [path, setPath] = useState<StorageItem[]>([]);
  const [input, setInput] = useState("");
  const [debounced] = useDebouncedValue(input.trim(), 250);
  const current = path.at(-1) ?? root;
  const crumbs = [root, ...path];
  const navigate = (next: StorageItem[]) => { setPath(next); setInput(""); };
  const open = (item: StorageItem) => {
    if (item.kind === "folder") navigate([...path, item]);
    else onFile(item);
  };
  const searchLabel = t("Search {{name}}", { name: current?.name ?? providerNames[session.provider] });
  return <div className={classes.browser}>
    <div className={classes.browserTools}>
      <nav className={classes.crumbs} aria-label={t("Folder path")}>
        {crumbs.map((folder,index) => {
          if (crumbs.length > 4 && index > 0 && index < crumbs.length - 2) {
            if (index !== 1) return null;
            return <Menu key="ancestors" position="bottom-start">
              <Menu.Target><ActionIcon variant="subtle" color="gray" size="xs" aria-label={t("Parent folders")}><IconDots size={15}/></ActionIcon></Menu.Target>
              <Menu.Dropdown>{path.slice(0,-2).map((ancestor,i) =>
                <Menu.Item key={ancestor.itemId} onClick={() => navigate(path.slice(0,i+1))}>{ancestor.name}</Menu.Item>)}</Menu.Dropdown>
            </Menu>;
          }
          const label = folder?.name ?? providerNames[session.provider];
          return <span key={index} className={classes.crumb}>
            {index > 0 && <IconChevronRight size={13}/>}
            {index < crumbs.length - 1
              ? <UnstyledButton title={label} onClick={() => navigate(path.slice(0,index))}>{label}</UnstyledButton>
              : <Text size="sm" fw={600} truncate component="span" title={label}>{label}</Text>}
          </span>;
        })}
      </nav>
      <TextInput size="xs" className={classes.search} aria-label={searchLabel} placeholder={searchLabel}
        leftSection={<IconSearch size={14}/>} value={input} maxLength={255}
        onChange={event => setInput(event.currentTarget.value)}
        rightSection={input && <ActionIcon size="xs" variant="subtle" color="gray" onClick={() => setInput("")} aria-label={t("Clear search")}><IconX size={12}/></ActionIcon>}/>
    </div>
    {input.trim() && input.trim() !== debounced ? <StorageSkeleton/> :
      <FolderContents {...props} key={current?.itemId ?? "root"} folderId={current?.itemId} open={open} query={input.trim() ? debounced : ""}/>}
  </div>;
}
