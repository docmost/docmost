import { ActionIcon, Group, Loader, Select, Text, VisuallyHidden } from "@mantine/core";
import { useMergedRef, useResizeObserver } from "@mantine/hooks";
import { IconChevronLeft, IconChevronRight, IconMinus, IconPlus } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy, RenderTask } from "pdfjs-dist";
import classes from "./pdf-document-preview.module.css";

const MAX_CANVAS_PIXELS = 4_000_000;
const MAX_CANVAS_DIMENSION = 4096;
const PDF_CSS_SCALE = 96 / 72;
const PAGE_PADDING = 24;
const ZOOM_LEVELS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];
type Zoom = "width" | "page" | number;

export function PdfDocumentPreview({
  file,
  name,
  onError,
}: {
  file: Blob;
  name: string;
  onError: () => void;
}) {
  const { t } = useTranslation();
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageText, setPageText] = useState("");
  const [busy, setBusy] = useState(true);
  const [zoom, setZoom] = useState<Zoom>("width");
  const [renderedScale, setRenderedScale] = useState(1);
  const [measureViewport, { width, height }] = useResizeObserver<HTMLDivElement>();
  const viewport = useRef<HTMLDivElement>(null);
  const viewportRef = useMergedRef(viewport, measureViewport);
  const surface = useRef<HTMLDivElement>(null);
  const errorHandler = useRef(onError);
  errorHandler.current = onError;

  useEffect(() => {
    let cancelled = false;
    let task: PDFDocumentLoadingTask;
    setDocument(null);
    setPageNumber(1);
    setZoom("width");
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
    open().catch(() => {
      if (!cancelled) errorHandler.current();
    });
    return () => {
      cancelled = true;
      void task?.destroy();
    };
  }, [file]);

  useEffect(() => {
    if (viewport.current) {
      viewport.current.scrollTop = 0;
      viewport.current.scrollLeft = 0;
    }
  }, [file, pageNumber]);

  useEffect(() => {
    const host = surface.current;
    const container = viewport.current;
    if (!document || !host || !container || !width || !height) return;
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
      const original = page.getViewport({ scale: PDF_CSS_SCALE });
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      const fitWidth = Math.max(1, container.clientWidth - PAGE_PADDING) / original.width;
      const fitHeight = Math.max(1, container.clientHeight - PAGE_PADDING) / original.height;
      const displayScale =
        zoom === "width" ? fitWidth : zoom === "page" ? Math.min(fitWidth, fitHeight) : zoom;
      const scale = Math.min(
        displayScale * ratio,
        MAX_CANVAS_DIMENSION / Math.max(original.width, original.height),
        Math.sqrt(MAX_CANVAS_PIXELS / (original.width * original.height)),
      );
      const renderViewport = page.getViewport({ scale: scale * PDF_CSS_SCALE });
      canvas.width = Math.max(1, Math.floor(renderViewport.width));
      canvas.height = Math.max(1, Math.floor(renderViewport.height));
      // Display size is independent of the bounded canvas backing resolution.
      canvas.style.width = `${original.width * displayScale}px`;
      canvas.style.height = `${original.height * displayScale}px`;
      renderTask = page.render({ canvas, viewport: renderViewport });
      await renderTask.promise;
      if (cancelled) return;
      host.replaceChildren(canvas);
      setRenderedScale(displayScale);
      setBusy(false);
      // An image-only or damaged text layer can still have a readable canvas.
      const text = await page.getTextContent().catch(() => null);
      if (!cancelled && text)
        setPageText(text.items.flatMap((item) => ("str" in item ? [item.str] : [])).join(" "));
    }
    draw().catch(() => {
      if (!cancelled) errorHandler.current();
    });
    return () => {
      cancelled = true;
      renderTask?.cancel();
      page?.cleanup();
      host.replaceChildren();
      canvas.width = canvas.height = 0;
    };
  }, [document, pageNumber, zoom, width, height]);

  const currentScale = typeof zoom === "number" ? zoom : renderedScale;
  const zoomOut = [...ZOOM_LEVELS].reverse().find((level) => level < currentScale - 0.001);
  const zoomIn = ZOOM_LEVELS.find((level) => level > currentScale + 0.001);

  return (
    <div className={classes.viewer} role="group" aria-label={name}>
      <div
        className={classes.viewport}
        ref={viewportRef}
        tabIndex={0}
        role="region"
        aria-label={t("PDF preview for {{name}}", { name })}
      >
        <div className={classes.page} ref={surface} />
      </div>
      {busy && (
        <div className={classes.loading}>
          <Loader size="sm" />
        </div>
      )}
      <VisuallyHidden>{pageText}</VisuallyHidden>
      {document && (
        <Group className={classes.controls} gap="xs" justify="center">
          <Group gap={4} wrap="nowrap">
            <ActionIcon
              variant="subtle"
              color="gray"
              disabled={pageNumber === 1}
              title={t("Previous page")}
              aria-label={t("Previous page of {{name}}", { name })}
              onClick={() => setPageNumber(pageNumber - 1)}
            >
              <IconChevronLeft size={16} />
            </ActionIcon>
            <Text component="span" size="sm" aria-live="polite" className={classes.pageNumber}>
              {pageNumber} / {document.numPages}
            </Text>
            <ActionIcon
              variant="subtle"
              color="gray"
              disabled={pageNumber === document.numPages}
              title={t("Next page")}
              aria-label={t("Next page of {{name}}", { name })}
              onClick={() => setPageNumber(pageNumber + 1)}
            >
              <IconChevronRight size={16} />
            </ActionIcon>
          </Group>
          <Group gap={4} wrap="nowrap">
            <ActionIcon
              variant="subtle"
              color="gray"
              disabled={busy || zoomOut === undefined}
              title={t("Zoom out")}
              aria-label={t("Zoom out on {{name}}", { name })}
              onClick={() => zoomOut !== undefined && setZoom(zoomOut)}
            >
              <IconMinus size={16} />
            </ActionIcon>
            <Select
              size="xs"
              w={132}
              aria-label={t("Zoom for {{name}}", { name })}
              value={String(zoom)}
              allowDeselect={false}
              data={[
                { value: "width", label: t("Fit to width") },
                { value: "page", label: t("Fit to page") },
                ...ZOOM_LEVELS.map((level) => ({ value: String(level), label: `${level * 100}%` })),
              ]}
              onChange={(value) =>
                value && setZoom(value === "width" || value === "page" ? value : Number(value))
              }
            />
            <ActionIcon
              variant="subtle"
              color="gray"
              disabled={busy || zoomIn === undefined}
              title={t("Zoom in")}
              aria-label={t("Zoom in on {{name}}", { name })}
              onClick={() => zoomIn !== undefined && setZoom(zoomIn)}
            >
              <IconPlus size={16} />
            </ActionIcon>
          </Group>
        </Group>
      )}
    </div>
  );
}
