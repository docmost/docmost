import { useEffect, useState } from "react";
import type { CloudStorageProvider } from "@docmost/editor-ext";
import { useQuery } from "@tanstack/react-query";
import type { StorageSession } from "./storage-access";
import { storageApi, type StorageItem, type StorageProblem, storageProblem } from "./storage-service";

export function useStorageItem(session: StorageSession, itemId: string, kind: StorageItem["kind"]) {
  return useQuery({
    queryKey: ["cloud-storage", session.key, "item", kind, itemId],
    queryFn: ({ signal }) => storageApi.item(session.provider, itemId, kind, signal),
    retry: false,
    gcTime: 0,
  });
}

type PreviewState =
  | { type: "idle" | "loading" | "unsupported" | "pending" }
  | { type: "error"; problem: StorageProblem }
  | { type: "html"; srcDoc: string }
  | { type: "image" | "pdf" | "embed"; url: string };

const rasterTypes = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const sheetTags = new Set(
  "table thead tbody tfoot tr td th col colgroup caption div span p br b strong i em u h1 h2 h3 h4 pre style img".split(
    " ",
  ),
);
const sheetAttributes = new Set([
  "rowspan",
  "colspan",
  "class",
  "style",
  "width",
  "height",
  "align",
  "valign",
  "alt",
]);

function spreadsheetDocument(source: string) {
  // Template contents are inert while we discard navigations and active elements.
  const template = document.createElement("template");
  template.innerHTML = source;
  for (const node of template.content.querySelectorAll("*")) {
    if (!sheetTags.has(node.localName) || node.namespaceURI !== "http://www.w3.org/1999/xhtml") {
      if (node.localName === "a") node.replaceWith(...node.childNodes);
      else node.remove();
      continue;
    }
    for (const attribute of Array.from(node.attributes)) {
      const inlineImage =
        node.localName === "img" &&
        attribute.name === "src" &&
        /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(attribute.value);
      if (!sheetAttributes.has(attribute.name) && !inlineImage) node.removeAttribute(attribute.name);
    }
  }
  const policy =
    "default-src 'none'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'";
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="' +
    policy +
    '"></head><body>' +
    template.innerHTML +
    "</body></html>"
  );
}

function boxFrameUrl(raw: string) {
  try {
    const url = new URL(raw);
    return url.protocol === "https:" &&
      /^(?:[a-z0-9-]+\.)?app\.box\.com$/.test(url.hostname) &&
      !url.port &&
      !url.username &&
      !url.password &&
      url.pathname.startsWith("/preview/expiring_embed/")
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function useStoragePreview(
  provider: CloudStorageProvider,
  itemId: string,
  enabled: boolean,
  thumbnail = false,
  attempt = 0,
): PreviewState {
  const key = JSON.stringify([provider, itemId, enabled, thumbnail, attempt]);
  const [result, setResult] = useState<{ key: string; value: PreviewState } | null>(null);
  // Never reuse a revoked object URL after pausing or switching files.
  if (result && result.key !== key) setResult(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    const { signal } = controller;
    let objectUrl: string | undefined;
    async function load(): Promise<PreviewState> {
      let expected: string | undefined;
      if (!thumbnail) {
        const preview = await storageApi.preview(provider, itemId, signal);
        if (signal.aborted) return { type: "idle" };
        if (preview.type === "embed") {
          const url = provider === "box" && boxFrameUrl(preview.url);
          return url ? { type: "embed", url } : { type: "unsupported" };
        }
        if (preview.type !== "content" || provider !== "dropbox") return { type: "unsupported" };
        expected = preview.contentType;
        if (expected === "application/pdf" && !navigator.pdfViewerEnabled) return { type: "unsupported" };
      }
      const blob = await storageApi.bytes(provider, thumbnail ? "thumbnail" : "content", itemId, signal);
      if (signal.aborted) return { type: "idle" };
      const mime = blob.type.split(";")[0].toLowerCase();
      if (!thumbnail && expected !== mime) return { type: "unsupported" };
      if (!thumbnail && mime === "text/html") {
        const html = await blob.text();
        return signal.aborted ? { type: "idle" } : { type: "html", srcDoc: spreadsheetDocument(html) };
      }
      const pdf = !thumbnail && mime === "application/pdf";
      if (!pdf && !rasterTypes.has(mime)) return { type: "unsupported" };
      objectUrl = URL.createObjectURL(blob);
      return { type: pdf ? "pdf" : "image", url: objectUrl };
    }
    load()
      .then((value) => {
        if (!signal.aborted) setResult({ key, value });
      })
      .catch((error) => {
        const problem = storageProblem(error);
        const value: PreviewState =
          problem.code === "preview_unsupported"
            ? { type: "unsupported" }
            : problem.code === "preview_pending"
              ? { type: "pending" }
              : { type: "error", problem };
        if (!signal.aborted) setResult({ key, value });
      });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [provider, itemId, enabled, thumbnail, attempt, key]);
  if (!enabled) return { type: "idle" };
  return result?.key === key ? result.value : { type: "loading" };
}
