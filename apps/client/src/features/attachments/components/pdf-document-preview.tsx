import { ActionIcon, Group, Loader, Text, VisuallyHidden } from "@mantine/core";
import { IconChevronLeft, IconChevronRight } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import classes from "./pdf-document-preview.module.css";

const MAX_CANVAS_PIXELS = 4_000_000;
const MAX_CANVAS_DIMENSION = 4096;

export function PdfDocumentPreview({ file, name, onError }: {
  file: Blob;
  name: string;
  onError: () => void;
}) {
  const { t } = useTranslation();
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageText, setPageText] = useState("");
  const [busy, setBusy] = useState(true);
  const surface = useRef<HTMLDivElement>(null);
  const errorHandler = useRef(onError);
  errorHandler.current = onError;

  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask;
    setDocument(null);
    setPageNumber(1);
    setBusy(true);
    async function open() {
      const [pdfjs, worker, assets, bytes] = await Promise.all([
        import("pdfjs-dist/legacy/build/pdf.mjs"),
        import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"),
        import("./pdf-preview-assets"),
        file.arrayBuffer(),
      ]);
      if (cancelled) return;
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      task = pdfjs.getDocument({
        data: new Uint8Array(bytes),
        enableXfa: false,
        useWorkerFetch: false,
        BinaryDataFactory: assets.PdfPreviewAssets,
        maxImageSize: 32_000_000,
        canvasMaxAreaInBytes: 32_000_000,
      });
      const pdf = await task.promise;
      if (!cancelled) setDocument(pdf);
    }
    open().catch(() => { if (!cancelled) errorHandler.current(); });
    return () => { cancelled = true; void task?.destroy(); };
  }, [file]);

  useEffect(() => {
    const host = surface.current;
    if (!document || !host) return;
    let cancelled = false;
    let renderTask: RenderTask;
    let page: PDFPageProxy;
    const canvas = window.document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    setBusy(true);
    setPageText("");
    async function draw() {
      page = await document.getPage(pageNumber);
      if (cancelled) return;
      const original = page.getViewport({scale: 1});
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const fit = Math.min((host.clientWidth || 800) / original.width, (host.clientHeight || 900) / original.height);
      const scale = Math.min(fit * ratio, MAX_CANVAS_DIMENSION / Math.max(original.width, original.height),
        Math.sqrt(MAX_CANVAS_PIXELS / (original.width * original.height)));
      const viewport = page.getViewport({scale});
      canvas.width = Math.max(1, Math.floor(viewport.width));
      canvas.height = Math.max(1, Math.floor(viewport.height));
      renderTask = page.render({canvas, viewport});
      await renderTask.promise;
      if (cancelled) return;
      host.replaceChildren(canvas);
      setBusy(false);
      // An image-only or damaged text layer can still have a readable canvas.
      const text = await page.getTextContent().catch(() => null);
      if (!cancelled && text) setPageText(text.items.flatMap(item => "str" in item ? [item.str] : []).join(" "));
    }
    draw().catch(() => { if (!cancelled) errorHandler.current(); });
    return () => {
      cancelled = true;
      renderTask?.cancel();
      page?.cleanup();
      host.replaceChildren();
      canvas.width = canvas.height = 0;
    };
  }, [document, pageNumber]);

  return (
    <div className={classes.viewer} role="group" aria-label={name}>
      <div className={classes.page} ref={surface}/>
      {busy && <div className={classes.loading}><Loader color="gray" size="sm"/></div>}
      <VisuallyHidden>{pageText}</VisuallyHidden>
      {document && document.numPages > 1 && (
        <Group className={classes.controls} gap={4} wrap="nowrap">
          <ActionIcon variant="subtle" color="gray" size="sm" disabled={pageNumber === 1}
            aria-label={t("Previous page")} onClick={() => setPageNumber(pageNumber - 1)}>
            <IconChevronLeft size={16}/>
          </ActionIcon>
          <Text size="xs" aria-live="polite">{pageNumber} / {document.numPages}</Text>
          <ActionIcon variant="subtle" color="gray" size="sm" disabled={pageNumber === document.numPages}
            aria-label={t("Next page")} onClick={() => setPageNumber(pageNumber + 1)}>
            <IconChevronRight size={16}/>
          </ActionIcon>
        </Group>
      )}
    </div>
  );
}
