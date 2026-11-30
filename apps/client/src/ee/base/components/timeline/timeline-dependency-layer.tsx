import { memo, useEffect, useId, useState } from "react";
import { flushSync } from "react-dom";
import { useClickOutside } from "@mantine/hooks";
import { IconX } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type {
  TimelineDependencyEdge,
  TimelineDependencyLayout,
} from "@/ee/base/services/timeline-dependencies";
import type { TimelineLinkPreview } from "@/ee/base/components/timeline/use-timeline-link-drag";
import { TIMELINE_LINK_DOT_SIZE, TIMELINE_LINK_GAP } from "@/ee/base/components/timeline/timeline.constants";
import classes from "@/ee/base/styles/timeline.module.css";

const LINK_DOT_OFFSET_PX = TIMELINE_LINK_GAP + TIMELINE_LINK_DOT_SIZE / 2;
const LINK_DOT_RADIUS = (TIMELINE_LINK_DOT_SIZE - 1.5) / 2;
// matches the border-radius of .bar
const BAR_RADIUS = 8;

type TimelineDependencyLayerProps = {
  dependencies: TimelineDependencyLayout;
  trackWidth: number;
  height: number;
};

export const TimelineDependencyLayer = memo(function TimelineDependencyLayer({
  dependencies,
  trackWidth,
  height,
}: TimelineDependencyLayerProps) {
  return (
    <svg
      className={classes.dependencyLayer}
      width={trackWidth}
      height={height}
      aria-hidden
      data-timeline-dependencies
    >
      {dependencies.trunks.map((trunk) => (
        <path
          key={trunk.key}
          className={classes.dependencyLine}
          d={trunk.d}
          data-timeline-trunk={trunk.key}
        />
      ))}
      {dependencies.arrows.map((arrow) => (
        <path
          key={arrow.key}
          className={classes.dependencyLine}
          d={arrow.d}
          data-timeline-arrow={arrow.key}
          data-late={arrow.late || undefined}
        />
      ))}
      {dependencies.stubs.map((stub) => (
        <path
          key={stub.key}
          className={classes.dependencyLine}
          d={stub.d}
          data-timeline-stub={stub.key}
        />
      ))}
    </svg>
  );
});

type TimelineDependencyHitLayerProps = TimelineDependencyLayerProps & {
  editable: boolean;
  linkPreview: TimelineLinkPreview | null;
  onSelect?: (waitingId: string) => void;
  onRemove: (edge: TimelineDependencyEdge) => void;
};

// sits above the rows so its narrow hit areas get the pointer; everything else falls through
export const TimelineDependencyHitLayer = memo(function TimelineDependencyHitLayer({
  dependencies,
  trackWidth,
  height,
  editable,
  linkPreview,
  onSelect,
  onRemove,
}: TimelineDependencyHitLayerProps) {
  const { t } = useTranslation();
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const removeRef = useClickOutside<HTMLButtonElement>(
    () => setSelectedKey(null), undefined, undefined, !!selectedKey,
  );
  const clipId = `timeline-dependency-hits-${useId().replace(/[^\w-]/g, "")}`;
  // even-odd: the whole layer minus every bar in the window, so a stroke under a bar leaves the bar clickable
  const offBars =
    `M0 0H${trackWidth}V${height}H0Z` +
    dependencies.bars.map((bar) => `M${bar.x} ${bar.y}h${bar.width}v${bar.height}h${-bar.width}Z`).join("");

  const highlightKey = editable && !linkPreview ? (selectedKey ?? hoveredKey) : null;
  const highlight = highlightKey ? dependencies.arrows.find((arrow) => arrow.key === highlightKey) : undefined;
  const waitingBar = selectedKey && highlight
    ? dependencies.bars.find((bar) => bar.rowId === highlight.waitingId)
    : undefined;
  // Keep the same link under the pointer as it follows a segment shared by several arrows.
  const hitArrows = highlight
    ? [...dependencies.arrows.filter((arrow) => arrow !== highlight), highlight]
    : dependencies.arrows;
  const outlined = new Set([highlight?.blockerId, highlight?.waitingId, linkPreview?.targetRowId]);
  const linkFrom = linkPreview && dependencies.bars.find((bar) => bar.rowId === linkPreview.fromRowId);
  const linkStart = linkFrom && {
    x: linkPreview.side === "end" ? linkFrom.x + linkFrom.width + LINK_DOT_OFFSET_PX : linkFrom.x - LINK_DOT_OFFSET_PX,
    y: linkFrom.y + linkFrom.height / 2,
  };

  useEffect(() => {
    if (!selectedKey) return;
    if (!waitingBar) {
      setSelectedKey(null);
      return;
    }
    removeRef.current?.focus({ preventScroll: true });
  }, [selectedKey, waitingBar, removeRef]);

  return (
    <>
      <svg
        className={classes.dependencyLayer}
        width={trackWidth}
        height={height}
        aria-hidden
        data-timeline-dependency-hits
      >
        {editable && (
          <>
            <defs>
              <clipPath id={clipId}>
                <path d={offBars} clipRule="evenodd" data-dependency-clip />
              </clipPath>
            </defs>
            <g clipPath={`url(#${clipId})`}>
              {highlight && (
                <path
                  className={classes.dependencyHighlight}
                  d={highlight.d}
                  data-late={highlight.late || undefined}
                  data-dependency-highlight={highlight.key}
                />
              )}
              {hitArrows.map((arrow) => (
                <path
                  key={arrow.key}
                  className={classes.dependencyHit}
                  d={arrow.d}
                  data-dependency-arrow={arrow.key}
                  onPointerEnter={(event) => {
                    if (event.buttons === 0 && event.pointerType !== "touch" && hoveredKey !== arrow.key) {
                      // WebKit cancels the click if the hit path moves in the DOM during the press.
                      flushSync(() => setHoveredKey(arrow.key));
                    }
                  }}
                  onPointerLeave={() => setHoveredKey((current) => (current === arrow.key ? null : current))}
                  onClick={() => {
                    setSelectedKey(arrow.key);
                    onSelect?.(arrow.waitingId);
                  }}
                />
              ))}
            </g>
          </>
        )}
        {dependencies.stubs.map((stub) => {
          const title = stub.title || t("Untitled");
          return (
            <rect
              key={stub.key}
              className={classes.dependencyStubHit}
              {...stub.area}
              data-dependency-stub={stub.key}
            >
              <title>
                {stub.side === "start"
                  ? t("Waiting on {{title}}", { title })
                  : t("{{title}} is waiting on this", { title })}
              </title>
            </rect>
          );
        })}
        {dependencies.bars.map(
          (bar) =>
            outlined.has(bar.rowId) && (
              <rect
                key={bar.rowId}
                className={classes.dependencyBarHighlight}
                x={bar.x}
                y={bar.y}
                width={bar.width}
                height={bar.height}
                rx={BAR_RADIUS}
                data-dependency-bar={bar.rowId}
                data-link-target={linkPreview?.targetRowId === bar.rowId || undefined}
              />
            ),
        )}
        {linkStart && (
          <g data-dependency-link>
            <path
              className={classes.dependencyLinkLine}
              d={`M${linkStart.x} ${linkStart.y}L${linkPreview.x} ${linkPreview.y}`}
            />
            <circle className={classes.dependencyLinkDot} cx={linkStart.x} cy={linkStart.y} r={LINK_DOT_RADIUS} />
          </g>
        )}
      </svg>
      {highlight && waitingBar && waitingBar.x > 0 && waitingBar.x < trackWidth && (
        <button
          type="button"
          ref={removeRef}
          className={classes.removeDependency}
          style={{
            left: `calc(var(--timeline-table-width) + ${waitingBar.x}px)`,
            top: waitingBar.y + waitingBar.height / 2,
          }}
          aria-label={t("Remove dependency")}
          title={t("Remove dependency")}
          data-timeline-remove-dependency
          onMouseDown={(event) => event.preventDefault()}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              setSelectedKey(null);
            }
          }}
          onBlur={() => setSelectedKey(null)}
          onClick={() => {
            setSelectedKey(null);
            onRemove({ blockerId: highlight.blockerId, waitingId: highlight.waitingId });
          }}
        >
          <IconX size={10} stroke={3.5} aria-hidden />
        </button>
      )}
    </>
  );
});
