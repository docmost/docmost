const PRESS_TARGETS =
  "[data-timeline-bar], [data-timeline-creatable], [data-timeline-resize], [data-timeline-link], [data-dependency-arrow], [data-timeline-remove-dependency]";

export function isTimelinePress(event: Event): boolean {
  return (
    event.type === "mousedown" &&
    event.target instanceof Element &&
    event.target.closest(PRESS_TARGETS) !== null
  );
}
