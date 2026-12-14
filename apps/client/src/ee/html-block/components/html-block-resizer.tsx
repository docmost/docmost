import { type PointerEvent, type ReactNode, useState } from "react";
import clsx from "clsx";
import { clampHtmlBlockFixedHeight } from "../utils/html-block-height";
import resize from "@/features/editor/components/common/resizable-wrapper.module.css";
import classes from "./html-block-view.module.css";

type Size = { width: number | null; height: number };

type Props = {
  children: ReactNode;
  width: number | null;
  height: number | null;
  editable: boolean;
  selected: boolean;
  menuOpen: boolean;
  onResize: (changes: Partial<Size>) => void;
};

const handles = [
  ["left", -1, 0, classes.resizeSide],
  ["right", 1, 0, classes.resizeSide],
  ["bottom", 0, 1, resize.resizeHandleBottom],
  ["top-left", -1, -1, resize.cornerHandleTL],
  ["top-right", 1, -1, resize.cornerHandleTR],
  ["bottom-left", -1, 1, resize.cornerHandleBL],
  ["bottom-right", 1, 1, resize.cornerHandleBR],
] as const;

type Drag = {
  pointerId: number;
  cursor: string;
  startX: number;
  startY: number;
  startWidth: number;
  maxWidth: number;
  x: number;
  y: number;
  initial: Size;
  changes: Partial<Size>;
};

function resizeChanges(drag: Drag, event: PointerEvent) {
  const changes: Partial<Size> = {};
  const { startX, startY, startWidth, maxWidth, initial } = drag;
  // A centered block grows on both sides. Keep full width fluid.
  const dx = (event.clientX - startX) * drag.x * 2;
  const width = Math.min(maxWidth, Math.max(200, Math.round(startWidth + dx)));
  if (dx && width !== startWidth) {
    changes.width = width === maxWidth ? null : width;
  }
  const dy = (event.clientY - startY) * drag.y;
  const height = clampHtmlBlockFixedHeight(initial.height + dy);
  if (height !== initial.height) changes.height = height;
  return changes;
}

export function HtmlBlockResizer({
  children,
  width,
  height,
  editable,
  selected,
  menuOpen,
  onResize,
}: Props) {
  const [drag, setDrag] = useState<Drag | null>(null);

  // A remote size change or a switch to read mode wins over a local drag.
  if (
    drag &&
    (!editable ||
      drag.initial.width !== width ||
      drag.initial.height !== height)
  ) {
    setDrag(null);
  }

  const start = (event: PointerEvent<HTMLDivElement>, x: number, y: number) => {
    if (event.button !== 0 || drag || height === null) return;
    event.preventDefault();
    event.stopPropagation();
    const handle = event.currentTarget;
    const frame = handle.parentElement;
    handle.setPointerCapture(event.pointerId);
    setDrag({
      pointerId: event.pointerId,
      cursor: getComputedStyle(handle).cursor,
      startX: event.clientX,
      startY: event.clientY,
      startWidth: frame.getBoundingClientRect().width,
      maxWidth: frame.parentElement.getBoundingClientRect().width,
      x,
      y,
      initial: { width, height },
      changes: {},
    });
  };

  const move = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    setDrag({ ...drag, changes: resizeChanges(drag, event) });
  };

  const cancel = (event: PointerEvent) => {
    if (drag?.pointerId === event.pointerId) setDrag(null);
  };

  const finish = (event: PointerEvent) => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    setDrag(null);
    const changes = resizeChanges(drag, event);
    if (Object.keys(changes).length) onResize(changes);
  };

  const size = { width, height, ...drag?.changes };
  return (
    <div
      className={clsx(classes.frame, resize.wrapper, drag && resize.resizing)}
      style={{
        cursor: drag?.cursor,
        width: size.width ?? undefined,
        height: size.height ?? undefined,
      }}
      data-menu-open={menuOpen}
      data-selected={selected}
      data-resizing={!!drag}
    >
      {children}
      {editable &&
        height !== null &&
        handles.map(([name, x, y, className]) => (
          <div
            key={name}
            className={clsx(
              className,
              x !== 0 && y !== 0 && resize.cornerHandle,
            )}
            data-resize-handle={name}
            contentEditable={false}
            aria-hidden
            onPointerDown={(event) => start(event, x, y)}
            onPointerMove={move}
            onPointerUp={finish}
            onPointerCancel={cancel}
            onLostPointerCapture={cancel}
          >
            {name === "bottom" && <div className={resize.resizeBar} />}
          </div>
        ))}
    </div>
  );
}
