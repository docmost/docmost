const LAYOUT_PROPS = ["clientWidth", "clientHeight", "offsetWidth", "offsetHeight"] as const;

const size = { width: 0, height: 0 };
const originals = new Map<string, PropertyDescriptor | undefined>();

// jsdom has no layout; only the timeline scroller gets a size
export function stubScrollerLayout(width: number, height: number) {
  size.width = width;
  size.height = height;
  for (const prop of LAYOUT_PROPS) {
    originals.set(prop, Object.getOwnPropertyDescriptor(HTMLElement.prototype, prop));
    Object.defineProperty(HTMLElement.prototype, prop, {
      configurable: true,
      get(this: HTMLElement) {
        if (!this.hasAttribute("data-timeline-scroller")) return 0;
        return prop.endsWith("Width") ? size.width : size.height;
      },
    });
  }
}

export function setScrollerWidth(width: number) {
  size.width = width;
}

export function restoreScrollerLayout() {
  for (const [prop, descriptor] of originals) {
    if (descriptor) Object.defineProperty(HTMLElement.prototype, prop, descriptor);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>)[prop];
  }
  originals.clear();
}
