import { afterEach, expect, it, vi } from "vitest";
import { applyExtension } from "./base-embed.utils";

function rect(left: number, right: number) {
  return { left, right, width: right - left, x: left, y: 0, top: 0, bottom: 0, height: 0 } as DOMRect;
}

function extendEmbed(
  main: { left: number; right: number; paddingLeft: string; paddingRight: string },
  column: [number, number],
) {
  const mainElement = document.body.appendChild(document.createElement("main"));
  mainElement.style.paddingLeft = main.paddingLeft;
  mainElement.style.paddingRight = main.paddingRight;
  vi.spyOn(mainElement, "getBoundingClientRect").mockReturnValue(rect(main.left, main.right));
  const wrapper = mainElement.appendChild(document.createElement("div"));
  vi.spyOn(wrapper, "getBoundingClientRect").mockReturnValue(rect(...column));
  applyExtension(wrapper);
  return (name: string) => wrapper.style.getPropertyValue(name);
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it("reaches 8px from main's edges when no sidebar or aside is open", () => {
  const value = extendEmbed(
    { left: 0, right: 1600, paddingLeft: "16px", paddingRight: "16px" },
    [398, 1202],
  );

  expect(value("--embed-extend-l")).toBe("390px");
  expect(value("--embed-extend-r")).toBe("390px");
});

it("stops 8px clear of an open sidebar and aside", () => {
  const value = extendEmbed(
    { left: 0, right: 1600, paddingLeft: "316px", paddingRight: "366px" },
    [373, 1177],
  );

  expect(value("--embed-extend-l")).toBe("65px");
  expect(value("--embed-extend-r")).toBe("65px");
  expect(value("--embed-grid-pad-left")).toBe("65px");
  expect(value("--embed-grid-pad-right")).toBe("65px");
});

it("stays 8px inside a main without padding", () => {
  const value = extendEmbed(
    { left: 260, right: 1340, paddingLeft: "0px", paddingRight: "0px" },
    [400, 1100],
  );

  expect(value("--embed-extend-l")).toBe("132px");
  expect(value("--embed-extend-r")).toBe("232px");
});
