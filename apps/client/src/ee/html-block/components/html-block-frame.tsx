import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { useComputedColorScheme } from "@mantine/core";
import clsx from "clsx";
import {
  HTML_BLOCK_ALLOW,
  HTML_BLOCK_LOADING_HEIGHT,
  HTML_BLOCK_MIN_HEIGHT,
  HTML_BLOCK_PDF_SANDBOX,
  HTML_BLOCK_PROBE_MS,
} from "@/ee/html-block/html-block.constants";
import { buildHtmlBlockSrcdoc } from "@/ee/html-block/utils/html-block-srcdoc";
import { buildHtmlBlockSandbox } from "@/ee/html-block/utils/html-block-sandbox";
import { useHtmlBlockScope } from "@/ee/html-block/html-block-scope";
import { getHtmlBlocksSandbox } from "@/lib/config";
import {
  clampHtmlBlockHeight,
  createFitController,
  readHeightMessage,
} from "@/ee/html-block/utils/html-block-height";
import { HtmlBlockFrameTheme } from "@/ee/html-block/types/html-block.types";
import classes from "./html-block-frame.module.css";

type HtmlBlockFrameProps = {
  html: string;
  height: number | "fill" | null;
  title: string;
};

export function HtmlBlockFrame({ html, height, title }: HtmlBlockFrameProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const colorScheme = useComputedColorScheme("light", {
    getInitialValueInEffect: false,
  });
  const [theme, setTheme] = useState<HtmlBlockFrameTheme | null>(null);
  const [fittedHeight, setFittedHeight] = useState(HTML_BLOCK_LOADING_HEIGHT);
  const [fitController] = useState(() => createFitController());
  const fit = height === null;
  const { preloaded } = useHtmlBlockScope();
  // the PDF render page runs blocks on the server, so they get scripts only
  const sandbox = preloaded
    ? HTML_BLOCK_PDF_SANDBOX
    : buildHtmlBlockSandbox(getHtmlBlocksSandbox());
  const sameOrigin = sandbox.split(" ").includes("allow-same-origin");

  useLayoutEffect(() => {
    const textRoot = rootRef.current?.closest(".ProseMirror") ?? document.body;
    const style = getComputedStyle(textRoot);
    setTheme({
      colorScheme,
      fontFamily: style.fontFamily,
      textColor: style.color,
      fontSize: style.fontSize,
    });
  }, [colorScheme]);

  const srcdoc = useMemo(
    () => (theme ? buildHtmlBlockSrcdoc(html, theme, { sameOrigin }) : null),
    [html, theme, sameOrigin],
  );

  // subscribed during commit so the frame's first height message is never missed
  useLayoutEffect(() => {
    if (!srcdoc) return;

    fitController.reset();
    let probeTimer: ReturnType<typeof setTimeout> | undefined;
    let frameRequest: number | undefined;
    let pendingHeight = HTML_BLOCK_MIN_HEIGHT;

    const applyHeight = (next: number) => {
      pendingHeight = next;
      if (frameRequest !== undefined) return;
      frameRequest = requestAnimationFrame(() => {
        frameRequest = undefined;
        setFittedHeight(pendingHeight);
      });
    };

    const handleMessage = (event: MessageEvent) => {
      const reported = readHeightMessage(
        event,
        iframeRef.current?.contentWindow ?? null,
      );
      if (reported === null) return;

      clearTimeout(probeTimer);
      if (!fit) {
        applyHeight(reported);
        return;
      }

      const next = fitController.report(reported, performance.now());
      if (next !== null) applyHeight(next);
      if (fitController.state === "probing") {
        probeTimer = setTimeout(
          () => fitController.probeTimedOut(),
          HTML_BLOCK_PROBE_MS,
        );
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      clearTimeout(probeTimer);
      if (frameRequest !== undefined) cancelAnimationFrame(frameRequest);
    };
  }, [srcdoc, fit, fitController]);

  const frameHeight =
    height === "fill"
      ? "100%"
      : `${fit ? fittedHeight : clampHtmlBlockHeight(height)}px`;

  return (
    <div
      ref={rootRef}
      className={clsx(classes.root, height === "fill" && classes.fill)}
    >
      {srcdoc !== null && (
        <iframe
          ref={iframeRef}
          className={classes.frame}
          style={{ height: frameHeight }}
          srcDoc={srcdoc}
          title={title}
          sandbox={sandbox}
          allow={HTML_BLOCK_ALLOW}
          referrerPolicy="no-referrer"
        />
      )}
    </div>
  );
}
