import { Token } from 'marked';
import { mathToHtml, TEX_MARK } from './math-to-html';

interface MathInlineToken {
  type: 'mathInline';
  text: string;
  raw: string;
  hasMark: boolean;
}

const CJK = String.raw`[\u2010-\u2027\u3000-\uffef]`;

const BEFORE_FORMULA = [
  '^',
  String.raw`(?<=[\s(])`,
  // text without spaces, where "设$x$为" has a formula and "设$A和$B" has none
  String.raw`(?<=[^\s!-~])(?=\$(?!${CJK})[^$]*(?<!${CJK})\$)`,
  // "CO$_2$"
  String.raw`(?<=\w)(?=\$(?:\^|\\?_[\w{\\]))`,
].join('|');

// "($a) or ($b)" has no formula
const FORMULA_END = String.raw`(?<!\s|\)[^(]*\()\$(?!\d)`;

const inlineMathRegex = new RegExp(
  String.raw`^\$(?!\s|\$\$)((?:\\.|(?!\\).)+?)${FORMULA_END}(${TEX_MARK})?`,
);

const possibleMathRegex = new RegExp(
  String.raw`(?:${BEFORE_FORMULA})\$(?!\s|\$\$).*`,
  'g',
);

// "**$a** or **$b**" has no formula either
const maskedMathRegex = new RegExp(
  String.raw`(?:${BEFORE_FORMULA}|(?<=[*_~]))\$(?!\s|\$\$)(?:(.+?)(?<!\*\*|__|~~|\s[*_~])${FORMULA_END}|.*)`,
  'g',
);

// marked looks for the end of bold and italic text here, so hide the "*" and "_" of formulas
export function maskInlineMath(src: string): string {
  return src.replace(maskedMathRegex, (match, formula?: string) =>
    formula ? `$${'a'.repeat(formula.length)}$` : match,
  );
}

export const mathInlineExtension = {
  name: 'mathInline',
  level: 'inline',
  start(src: string) {
    // marked ends text at a line break itself
    const line = src.split('\n', 1)[0];
    if (!line.includes('$')) return;

    // if the first "$" that can open a formula finds no end, no later one on the line does
    for (const match of line.matchAll(possibleMathRegex)) {
      if (inlineMathRegex.test(match[0])) return match.index;
    }
  },
  tokenizer(src: string): MathInlineToken | undefined {
    const match = inlineMathRegex.exec(src);

    if (match) {
      return {
        type: 'mathInline',
        raw: match[0],
        text: match[1]?.trim(),
        hasMark: !!match[2],
      };
    }
  },
  renderer(token: Token) {
    const mathInlineToken = token as MathInlineToken;
    const latex = mathToHtml(mathInlineToken.text, mathInlineToken.hasMark);

    return `<span data-type="${mathInlineToken.type}" data-katex="true">${latex}</span>`;
  },
};
