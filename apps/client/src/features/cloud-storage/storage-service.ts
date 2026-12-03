import { isAxiosError } from "axios";
import api from "@/lib/api-client";
import type { CloudFileItem, CloudStorageProvider } from "@docmost/editor-ext";

export type StorageItem = CloudFileItem & {
  provider: CloudStorageProvider;
  kind: "file" | "folder";
  size?: number;
  mimeType?: string;
  modifiedAt?: string;
  modifiedBy?: string;
  hasThumbnail?: boolean;
};
export type StoragePage = { items: StorageItem[]; nextCursor?: string };
type Preview = { type: "embed"; url: string } | { type: "content"; contentType: string } | { type: "unsupported" };
export const providerNames = { box: "Box", dropbox: "Dropbox" };
export type StorageProblem = { code: string; integrationId?: string };

export function storageProblem(error: unknown): StorageProblem {
  const body = isAxiosError<StorageProblem>(error) && error.response?.data;
  return body && typeof body.code === "string" ? body : { code: "provider_error" };
}

async function request<T>(provider: CloudStorageProvider, action: string, body: object, signal?: AbortSignal): Promise<T> {
  const result = await api.post<T>("/integrations/storage/" + provider + "/" + action, body, { signal });
  return result.data;
}

export const storageApi = {
  resolve: (provider: CloudStorageProvider, url: string) =>
    request<StorageItem>(provider, "resolve", { url }),
  item: (provider: CloudStorageProvider, itemId: string, kind: StorageItem["kind"], signal: AbortSignal) =>
    request<StorageItem>(provider, "item", { itemId, kind }, signal),
  page: (provider: CloudStorageProvider, folderId: string | undefined, query: string, cursor: string | undefined, signal: AbortSignal) =>
    request<StoragePage>(provider, query ? "search" : "children", { folderId, query: query || undefined, cursor }, signal),
  preview: (provider: CloudStorageProvider, itemId: string, signal: AbortSignal) =>
    request<Preview>(provider, "preview", { itemId }, signal),
  bytes: (provider: CloudStorageProvider, action: "content" | "thumbnail", itemId: string, signal: AbortSignal) =>
    api.post<Blob, Blob>("/integrations/storage/" + provider + "/" + action, { itemId }, { signal, responseType: "blob" }),
};
