import api from "@/lib/api-client";
import {
  ICopyPageToSpace,
  IExportPageParams,
  IMovePage,
  IMovePageToSpace,
  IPage,
  IPageInput,
  IRecentlyViewedPage,
  SidebarPagesParams,
} from '@/features/page/types/page.types';
import { QueryParams } from "@/lib/types";
import { IPagination } from "@/lib/types.ts";
import { saveAs } from "file-saver";
import { v7 as uuid7 } from "uuid";
import { InfiniteData } from "@tanstack/react-query";
import { IFileTask } from '@/features/file-task/types/file-task.types.ts';
import type { UploadTarget } from "@docmost/editor-ext";
import type {
  DiagramType,
  IAttachment,
} from "@/features/attachments/types/attachment.types.ts";

export async function createPage(data: Partial<IPage>): Promise<IPage> {
  const req = await api.post<IPage>("/pages/create", data);
  return req.data;
}

export async function getPageById(
  pageInput: Partial<IPageInput>,
): Promise<IPage> {
  // The properties panel fetches its own live, permission-aware copy.
  const req = await api.post<IPage>("/pages/info", {
    ...pageInput,
    includeProperties: false,
  });
  return req.data;
}

export async function updatePage(data: Partial<IPageInput>): Promise<IPage> {
  const req = await api.post<IPage>("/pages/update", data);
  return req.data;
}

export async function deletePage(pageId: string, permanentlyDelete = false): Promise<void> {
  await api.post("/pages/delete", { pageId, permanentlyDelete });
}

export async function getDeletedPages(
  spaceId: string,
  params?: QueryParams,
): Promise<IPagination<IPage>> {
  const req = await api.post("/pages/trash", { spaceId, ...params });
  return req.data;
}

export async function restorePage(pageId: string): Promise<IPage> {
  const response = await api.post<IPage>("/pages/restore", { pageId });
  return response.data;
}

export async function movePage(data: IMovePage) {
  const req = await api.post<Pick<IPage, "updatedAt">>("/pages/move", data);
  return req.data;
}

export async function movePageToSpace(data: IMovePageToSpace): Promise<void> {
  await api.post<void>("/pages/move-to-space", data);
}

export async function duplicatePage(data: ICopyPageToSpace): Promise<IPage> {
  const req = await api.post<IPage>("/pages/duplicate", data);
  return req.data;
}

export async function getSidebarPages(
  params: SidebarPagesParams,
): Promise<IPagination<IPage>> {
  const req = await api.post("/pages/sidebar-pages", params);
  return req.data;
}

export async function getAllSidebarPages(
  params: SidebarPagesParams,
): Promise<InfiniteData<IPagination<IPage>, unknown>> {
  let cursor: string | undefined = undefined;
  const pages: IPagination<IPage>[] = [];
  const pageParams: (string | undefined)[] = [];

  do {
    const req = await api.post("/pages/sidebar-pages", { ...params, cursor, limit: 100 });

    const data: IPagination<IPage> = req.data;
    pages.push(data);
    pageParams.push(cursor);

    cursor = data.meta.nextCursor ?? undefined;
  } while (cursor);

  return {
    pageParams,
    pages,
  };
}

export async function getPageBreadcrumbs(
  pageId: string,
): Promise<Partial<IPage[]>> {
  const req = await api.post("/pages/breadcrumbs", { pageId });
  return req.data;
}

export async function visitPage(pageId: string): Promise<void> {
  await api.post("/pages/visit", { pageId });
}

export async function getRecentlyViewedPages(
  signal: AbortSignal,
): Promise<IRecentlyViewedPage[]> {
  const req = await api.post<IRecentlyViewedPage[]>(
    "/pages/recently-viewed",
    undefined,
    { signal },
  );
  return req.data;
}

export async function getRecentChanges(
  params?: QueryParams & { spaceId?: string },
): Promise<IPagination<IPage>> {
  const req = await api.post("/pages/recent", params);
  return req.data;
}

export async function getCreatedByPages(
  params?: QueryParams & { userId?: string; spaceId?: string },
): Promise<IPagination<IPage>> {
  const req = await api.post("/pages/created-by-user", params);
  return req.data;
}

export async function exportPage(data: IExportPageParams): Promise<void> {
  const req = await api.post("/pages/export", data, {
    responseType: "blob",
  });

  const fileName = req?.headers["content-disposition"]
    .split("filename=")[1]
    .replace(/"/g, "");

  let decodedFileName = fileName;
  try {
    decodedFileName = decodeURIComponent(fileName);
  } catch (err) {
    // fallback to raw filename
  }

  saveAs(req.data, decodedFileName);
}

export async function exportPageToDocx(data: { pageId: string }): Promise<void> {
  const req = await api.post("/docx-export", data, {
    responseType: "blob",
  });

  const fileName = req?.headers["content-disposition"]
    .split("filename=")[1]
    .replace(/"/g, "");

  let decodedFileName = fileName;
  try {
    decodedFileName = decodeURIComponent(fileName);
  } catch (err) {
    // fallback to raw filename
  }

  saveAs(req.data, decodedFileName);
}

export async function importPage(file: File, spaceId: string) {
  const formData = new FormData();
  formData.append("spaceId", spaceId);
  formData.append("file", file);

  const req = await api.post<IPage>("/pages/import", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });

  return req.data;
}

export async function importZip(
  file: File,
  spaceId: string,
  source?: string,
): Promise<IFileTask> {
  const formData = new FormData();
  formData.append("spaceId", spaceId);
  formData.append("source", source);
  formData.append("file", file);

  const req = await api.post<any>("/pages/import-zip", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });

  return req.data;
}

export async function getAttachmentInfo(
  attachmentId: string,
): Promise<IAttachment> {
  const req = await api.post<IAttachment>("/files/info", {
    attachmentId,
  });
  return req.data;
}

export async function uploadFile(
  file: File,
  uploadTarget: UploadTarget,
  options?: {
    type: DiagramType;
    previousAttachmentId?: string;
    publishId?: string;
  },
): Promise<IAttachment> {
  const formData = new FormData();
  if (options?.previousAttachmentId) {
    formData.append("previousAttachmentId", options.previousAttachmentId);
  }
  if (options?.type) {
    formData.append("type", options.type);
    formData.append("publishId", options.publishId ?? uuid7());
  }
  if ("pageId" in uploadTarget) {
    formData.append("pageId", uploadTarget.pageId);
  } else {
    formData.append("templateId", uploadTarget.templateId);
  }
  formData.append("file", file);

  const req = await api.post<IAttachment>("/files/upload", formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });

  return req as unknown as IAttachment;
}
