import CSSTextParser from 'happy-dom/lib/css/declaration/utilities/CSSTextParser.js';

const MAX_DECLARATION_LENGTH = 500;

// a ";" inside parentheses belongs to the value, unless they are never closed
function* splitDeclarations(cssText: string) {
  const lastClosing = cssText.lastIndexOf(')');
  let inParentheses = false;
  let start = 0;

  for (let i = 0; i < cssText.length; i++) {
    const char = cssText[i];
    if (char === '(') {
      inParentheses = i < lastClosing;
    } else if (char === ')') {
      inParentheses = false;
    } else if (char === ';' && !inParentheses) {
      yield cssText.slice(start, i);
      start = i + 1;
    }
  }
  yield cssText.slice(start);
}

// replaces the library's parser, which reads the same text many times over
CSSTextParser.parse = (cssText) => {
  const result: ReturnType<typeof CSSTextParser.parse> = {
    rules: [],
    variables: {},
  };

  for (const text of splitDeclarations(cssText)) {
    const isClosed = text.lastIndexOf(')') >= text.lastIndexOf('(');
    if (!isClosed || text.length > MAX_DECLARATION_LENGTH) continue;

    const declaration = text.replace(/\s+/g, ' ').trim();
    const colon = declaration.indexOf(':');
    if (colon < 1) continue;

    const name = declaration.slice(0, colon).trim();
    const important = declaration.endsWith('!important');
    const value = declaration
      .slice(colon + 1, important ? -'!important'.length : undefined)
      .trim();
    if (!value) continue;

    if (name.startsWith('--')) result.variables[name] = value;
    result.rules.push({ name, value, important });
  }

  return result;
};
