import { fireEvent } from "@testing-library/react";
import { vi } from "vitest";

class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.pointerType = init.pointerType ?? "mouse";
  }
}

const CAPTURE_METHODS = ["setPointerCapture", "releasePointerCapture", "hasPointerCapture"];

// jsdom has no PointerEvent and no pointer capture
export function stubPointerEvents() {
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  Object.assign(HTMLElement.prototype, {
    setPointerCapture: vi.fn(),
    releasePointerCapture: vi.fn(),
    hasPointerCapture: vi.fn(() => true),
  });
}

export function restorePointerCapture() {
  for (const name of CAPTURE_METHODS) {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
  }
}

export const pointer = (clientX: number, init: PointerEventInit = {}) => ({
  pointerId: 1,
  pointerType: "mouse",
  clientX,
  clientY: 100,
  ...init,
});

export const press = (target: Element, clientX: number, init: PointerEventInit = {}) =>
  fireEvent.pointerDown(target, pointer(clientX, { button: 0, buttons: 1, ...init }));

export const movePointer = (target: Element, clientX: number, init: PointerEventInit = {}) =>
  fireEvent.pointerMove(target, pointer(clientX, { buttons: 1, ...init }));

export const releasePointer = (target: Element, clientX: number, init: PointerEventInit = {}) =>
  fireEvent.pointerUp(target, pointer(clientX, { button: 0, buttons: 0, ...init }));

export function dragPointer(target: Element, from: number, to: number, init: PointerEventInit = {}) {
  press(target, from, init);
  movePointer(target, to, init);
  releasePointer(target, to, init);
}
