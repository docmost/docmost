import { isAxiosError } from "axios";
import api from "@/lib/api-client";
import {
  sanitizeCloudFileItems,
  sanitizeCloudItemId,
  sanitizeCloudStorageUrl,
  type CloudFileItem,
  type CloudStorageProvider,
} from "@docmost/editor-ext";

export type StorageItem = CloudFileItem & {
  provider: CloudStorageProvider;
  kind: "file" | "folder";
  size?: number;
  mimeType?: string;
  modifiedAt?: string;
  modifiedBy?: string;
  hasThumbnail?: boolean;
};

export function storageItemKey(item: StorageItem) {
  return item.kind + ":" + item.itemId;
}

export type StoragePage = { items: StorageItem[]; nextCursor?: string };
type Preview =
  | { type: "embed"; url: string }
  | { type: "content"; contentType: string }
  | { type: "unsupported" };
export const providerNames = { box: "Box", dropbox: "Dropbox" };
export type StorageProblem = { code: string; integrationId?: string };

function dropboxReferenceUrl(itemId: string) {
  return "https://www.dropbox.com/home?docmost_item_id=" + encodeURIComponent(itemId);
}

export function isDropboxHomeUrl(url: string) {
  return /^https:\/\/(?:www\.)?dropbox\.com\/home(?:[/?#]|$)/i.test(url);
}

export function storageLinkReferenceUrl(value: unknown, provider: CloudStorageProvider) {
  const safe = sanitizeCloudStorageUrl(value, provider);
  if (provider !== "dropbox" || !isDropboxHomeUrl(safe)) return safe;
  const url = new URL(safe);
  const ids = url.searchParams.getAll("docmost_item_id");
  const id = ids.length === 1 && sanitizeCloudItemId(ids[0], provider);
  return id ? dropboxReferenceUrl(id) : "";
}

// Only the person inserting the link can identify a path in their Dropbox mount.
export async function resolveDropboxReference(url: string): Promise<string> {
  const safe = sanitizeCloudStorageUrl(url, "dropbox");
  if (!safe) return "";
  const reference = storageLinkReferenceUrl(safe, "dropbox");
  if (reference || new URL(safe).searchParams.has("docmost_item_id")) return reference;
  try {
    const item = await storageApi.resolve("dropbox", safe);
    const id = item.provider === "dropbox" && sanitizeCloudItemId(item.itemId, "dropbox");
    return id ? dropboxReferenceUrl(id) : "";
  } catch {
    return "";
  }
}

export function storageReferences(items: unknown, provider: CloudStorageProvider): CloudFileItem[] {
  const references = sanitizeCloudFileItems(items, provider);
  if (provider !== "dropbox") return references;
  // A Dropbox path belongs to the viewer's mount. Persist only its stable ID.
  return references.map((item) => ({
    ...item,
    webUrl: dropboxReferenceUrl(item.itemId),
  }));
}

export function storageProblem(error: unknown): StorageProblem {
  const body = isAxiosError<StorageProblem>(error) && error.response?.data;
  return body && typeof body.code === "string" ? body : { code: "provider_error" };
}

async function request<T>(
  provider: CloudStorageProvider,
  action: string,
  body: object,
  signal?: AbortSignal,
): Promise<T> {
  const result = await api.post<T>("/integrations/" + provider + "/" + action, body, { signal });
  return result.data;
}

export const storageApi = {
  resolve: (provider: CloudStorageProvider, url: string) =>
    request<StorageItem>(provider, "resolve", { url }),
  item: (provider: CloudStorageProvider, itemId: string, kind: StorageItem["kind"], signal: AbortSignal) =>
    request<StorageItem>(provider, "item", { itemId, kind }, signal),
  page: (
    provider: CloudStorageProvider,
    folderId: string | undefined,
    query: string,
    cursor: string | undefined,
    signal: AbortSignal,
  ) =>
    request<StoragePage>(
      provider,
      query ? "search" : "children",
      { folderId, query: query || undefined, cursor },
      signal,
    ),
  preview: (provider: CloudStorageProvider, itemId: string, signal: AbortSignal) =>
    request<Preview>(provider, "preview", { itemId }, signal),
  bytes: (
    provider: CloudStorageProvider,
    action: "content" | "thumbnail",
    itemId: string,
    signal: AbortSignal,
  ) =>
    api.post<Blob, Blob>(
      "/integrations/" + provider + "/" + action,
      { itemId },
      { signal, responseType: "blob" },
    ),
};
