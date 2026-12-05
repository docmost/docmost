// UI kit only: shows hover and focus styles without a pointer or keyboard. Every rule that uses
// :hover or :focus(-visible|-within) gets a copy right after it, in the same sheet, layer and
// media block, that matches inside an element with data-ly-force="hover" or "focus".
// The replacement :is([attr], [attr] *) has the specificity of the pseudo-class it replaces.

const STATE_PSEUDO = /(?<!:):(hover|focus-visible|focus-within|focus)(?![\w-])/g;

const forced = (state: "hover" | "focus") =>
  `:is([data-ly-force~="${state}"], [data-ly-force~="${state}"] *)`;

export function rewriteStateSelector(selector: string): string | null {
  let changed = false;
  const rewritten = selector.replace(STATE_PSEUDO, (_match, name: string) => {
    changed = true;
    return forced(name === "hover" ? "hover" : "focus");
  });
  return changed ? rewritten : null;
}

type RuleParent = CSSStyleSheet | CSSGroupingRule;

export function installForcedStates(): () => void {
  const inserted: { parent: RuleParent; rule: CSSRule }[] = [];
  const done = new WeakSet<CSSStyleSheet>();

  const visit = (parent: RuleParent) => {
    // Backwards, so an insert never shifts a rule that is still to be visited.
    for (let i = parent.cssRules.length - 1; i >= 0; i--) {
      const rule = parent.cssRules[i];
      if (rule instanceof CSSStyleRule) {
        const selector = rewriteStateSelector(rule.selectorText);
        if (!selector) continue;
        try {
          parent.insertRule(`${selector} { ${rule.style.cssText} }`, i + 1);
          inserted.push({ parent, rule: parent.cssRules[i + 1] });
        } catch {
          // A selector the engine rejects stays without a forced copy.
        }
      } else if (typeof CSSGroupingRule !== "undefined" && rule instanceof CSSGroupingRule) {
        visit(rule);
      }
    }
  };

  const scan = () => {
    for (const sheet of Array.from(document.styleSheets)) {
      if (done.has(sheet)) continue;
      done.add(sheet);
      try {
        visit(sheet);
      } catch {
        // Cross-origin sheets cannot be read.
      }
    }
  };

  scan();
  // Vite replaces a <style> element's text on hot updates, which creates a new sheet.
  const observer = new MutationObserver(scan);
  observer.observe(document.head, { childList: true, subtree: true, characterData: true });

  return () => {
    observer.disconnect();
    for (const { parent, rule } of inserted.reverse()) {
      const index = Array.from(parent.cssRules).indexOf(rule);
      if (index >= 0) parent.deleteRule(index);
    }
  };
}
