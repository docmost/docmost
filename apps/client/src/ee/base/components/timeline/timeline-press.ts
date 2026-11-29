const PRESS_TARGETS =
  "[data-timeline-bar], [data-timeline-creatable], [data-timeline-resize], [data-timeline-link], [data-dependency-arrow]";

export function isTimelinePress(event: Event): boolean {
  return (
    event.type === "mousedown" &&
    event.target instanceof Element &&
    event.target.closest(PRESS_TARGETS) !== null
  );
}
