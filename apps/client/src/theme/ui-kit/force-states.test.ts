import { installForcedStates, rewriteStateSelector } from "./force-states";

const HOVER = ':is([data-ly-force~="hover"], [data-ly-force~="hover"] *)';
const FOCUS = ':is([data-ly-force~="focus"], [data-ly-force~="focus"] *)';

describe("rewriteStateSelector", () => {
  it("returns null for selectors without hover or focus", () => {
    expect(rewriteStateSelector(".m_77c9d27d[data-disabled]")).toBeNull();
    expect(rewriteStateSelector(".a::before")).toBeNull();
  });

  it("replaces hover with the forced-state attribute", () => {
    expect(rewriteStateSelector(".a:hover .b")).toBe(`.a${HOVER} .b`);
  });

  it("treats focus, focus-visible and focus-within as one forced focus state", () => {
    expect(rewriteStateSelector(".a:focus-visible")).toBe(`.a${FOCUS}`);
    expect(rewriteStateSelector(".a:focus-within")).toBe(`.a${FOCUS}`);
    expect(rewriteStateSelector(".a:focus")).toBe(`.a${FOCUS}`);
  });

  it("rewrites inside :not and keeps :where", () => {
    expect(rewriteStateSelector(".a:not(:hover)")).toBe(`.a:not(${HOVER})`);
    expect(rewriteStateSelector(".m_99ac2aa1:where(:hover, :focus, [data-menu-active])")).toBe(
      `.m_99ac2aa1:where(${HOVER}, ${FOCUS}, [data-menu-active])`,
    );
  });

  it("rewrites every selector in a list", () => {
    expect(rewriteStateSelector(".a:hover, .b")).toBe(`.a${HOVER}, .b`);
  });
});

describe("installForcedStates", () => {
  it("inserts each rewritten rule right after its original and removes it on dispose", () => {
    const style = document.createElement("style");
    style.textContent = ".a { color: blue; } .a:hover { color: red; } .b { color: green; }";
    document.head.appendChild(style);
    const sheet = style.sheet as CSSStyleSheet;

    const dispose = installForcedStates();
    const selectors = Array.from(sheet.cssRules).map((rule) => (rule as CSSStyleRule).selectorText);
    expect(selectors).toEqual([".a", ".a:hover", `.a${HOVER}`, ".b"]);
    expect((sheet.cssRules[2] as CSSStyleRule).style.getPropertyValue("color")).toBe("red");

    dispose();
    expect(Array.from(sheet.cssRules).map((rule) => (rule as CSSStyleRule).selectorText)).toEqual([
      ".a",
      ".a:hover",
      ".b",
    ]);
    style.remove();
  });
});
