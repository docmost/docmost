import { memo, useId, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { Menu } from "@mantine/core";
import { IconLinkOff } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import type {
  TimelineDependencyEdge,
  TimelineDependencyLayout,
} from "@/ee/base/services/timeline-dependencies";
import type { TimelineLinkPreview } from "@/ee/base/components/timeline/use-timeline-link-drag";
import classes from "@/ee/base/styles/timeline.module.css";

// match .linkDot: a 10 px dot centred 8 px past the bar's outer edge
const LINK_DOT_OFFSET_PX = 8;
const LINK_DOT_RADIUS = 4.25;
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
  onRemove: (edge: TimelineDependencyEdge) => void;
};

type DependencyArrow = TimelineDependencyLayout["arrows"][number];
type ArrowMenu = { key: string; edge: TimelineDependencyEdge; x: number; y: number };

// sits above the rows so its narrow hit areas get the pointer; everything else falls through
export const TimelineDependencyHitLayer = memo(function TimelineDependencyHitLayer({
  dependencies,
  trackWidth,
  height,
  editable,
  linkPreview,
  onRemove,
}: TimelineDependencyHitLayerProps) {
  const { t } = useTranslation();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hoveredKey, setHoveredKey] = useState<string | null>(null);
  const [menu, setMenu] = useState<ArrowMenu | null>(null);
  const clipId = `timeline-dependency-hits-${useId().replace(/[^\w-]/g, "")}`;
  // even-odd: the whole layer minus every bar in the window, so a stroke under a bar leaves the bar clickable
  const offBars =
    `M0 0H${trackWidth}V${height}H0Z` +
    dependencies.bars.map((bar) => `M${bar.x} ${bar.y}h${bar.width}v${bar.height}h${-bar.width}Z`).join("");

  const highlightKey = editable ? (menu?.key ?? hoveredKey) : null;
  const highlight = highlightKey ? dependencies.arrows.find((arrow) => arrow.key === highlightKey) : undefined;
  const outlined = new Set([highlight?.blockerId, highlight?.waitingId, linkPreview?.targetRowId]);
  const linkFrom = linkPreview && dependencies.bars.find((bar) => bar.rowId === linkPreview.fromRowId);
  const linkStart = linkFrom && {
    x: linkPreview.side === "end" ? linkFrom.x + linkFrom.width + LINK_DOT_OFFSET_PX : linkFrom.x - LINK_DOT_OFFSET_PX,
    y: linkFrom.y + linkFrom.height / 2,
  };

  const openMenu = (event: ReactMouseEvent, { key, blockerId, waitingId }: DependencyArrow) => {
    const origin = svgRef.current?.getBoundingClientRect();
    if (!origin) return;
    setMenu({ key, edge: { blockerId, waitingId }, x: event.clientX - origin.left, y: event.clientY - origin.top });
  };

  return (
    <>
      <svg
        ref={svgRef}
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
              {dependencies.arrows.map((arrow) => (
                <path
                  key={arrow.key}
                  className={classes.dependencyHit}
                  d={arrow.d}
                  data-dependency-arrow={arrow.key}
                  onPointerEnter={(event) => {
                    // a link drag passing over an arrow leaves it alone
                    if (event.buttons === 0) setHoveredKey(arrow.key);
                  }}
                  onPointerLeave={() => setHoveredKey((current) => (current === arrow.key ? null : current))}
                  onClick={(event) => openMenu(event, arrow)}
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
      {editable && menu && (
        <Menu opened onClose={() => setMenu(null)} position="bottom-start" withinPortal>
          <Menu.Target>
            <div
              className={classes.dependencyMenuAnchor}
              style={{ left: `calc(var(--timeline-table-width) + ${menu.x}px)`, top: menu.y }}
              aria-hidden
            />
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Item leftSection={<IconLinkOff size={14} />} onClick={() => onRemove(menu.edge)}>
              {t("Remove dependency")}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>
      )}
    </>
  );
});
