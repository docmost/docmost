import { memo } from "react";
import { useTranslation } from "react-i18next";
import type { TimelineDependencyShapes } from "@/ee/base/components/timeline/use-timeline-dependencies";
import classes from "@/ee/base/styles/timeline.module.css";

type TimelineDependencyLayerProps = {
  dependencies: TimelineDependencyShapes;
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

type TimelineDependencyHitLayerProps = TimelineDependencyLayerProps & { editable: boolean };

// sits above the rows so its narrow hit areas get the pointer; everything else falls through
export const TimelineDependencyHitLayer = memo(function TimelineDependencyHitLayer({
  dependencies,
  trackWidth,
  height,
  editable,
}: TimelineDependencyHitLayerProps) {
  const { t } = useTranslation();
  return (
    <svg
      className={classes.dependencyLayer}
      width={trackWidth}
      height={height}
      aria-hidden
      data-timeline-dependency-hits
    >
      {editable &&
        dependencies.arrows.map((arrow) => (
          <path
            key={arrow.key}
            className={classes.dependencyHit}
            d={arrow.d}
            data-dependency-arrow={arrow.key}
          />
        ))}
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
    </svg>
  );
});
