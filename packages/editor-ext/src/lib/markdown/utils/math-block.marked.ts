import { Token } from 'marked';
import { mathToHtml, TEX_MARK } from './math-to-html';

interface MathBlockToken {
  type: 'mathBlock';
  text: string;
  raw: string;
  hasMark: boolean;
}

const blockMathRegex = new RegExp(
  String.raw`^\$\$(?!(\$))([\s\S]+?)\$\$(\s*${TEX_MARK})?`,
);

export const mathBlockExtension = {
  name: 'mathBlock',
  level: 'block',
  tokenizer(src: string): MathBlockToken | undefined {
    const match = blockMathRegex.exec(src);

    if (match) {
      return {
        type: 'mathBlock',
        raw: match[0],
        text: match[2]?.trim(),
        hasMark: !!match[3],
      };
    }
  },
  renderer(token: Token) {
    const mathBlockToken = token as MathBlockToken;
    const latex = mathToHtml(mathBlockToken.text, mathBlockToken.hasMark);

    return `<div data-type="${mathBlockToken.type}" data-katex="true">${latex}</div>`;
  },
};
