import { calloutExtension } from './callout.marked';
import { footnoteDefExtension } from './footnotes.marked';
import { mathBlockExtension } from './math-block.marked';

// A paragraph goes no further than the first blank line, heading or code block.
const PARAGRAPH_END =
  /\n(?= *\n| {0,3}(?:#{1,6}\s|`{3,}[^`\n]*\n|~{3,}[^\n]*\n))/;

const BLOCK_OR_PARAGRAPH_END = new RegExp(
  `(?<callout>:::[a-zA-Z0-9]+\\s)|(?<math>(?<!\\\\)\\$\\$(?!\\$))|(?<footnote>^\\[\\^[^\\]\\s]+\\]:)|${PARAGRAPH_END.source}`,
  'gm',
);

// The part of a paragraph above a callout, formula or footnote that has no blank line before it.
export function textBeforeBlock(src: string): string {
  // a block at the very start was tried already
  BLOCK_OR_PARAGRAPH_END.lastIndex = 1;

  let match: RegExpExecArray | null;
  while ((match = BLOCK_OR_PARAGRAPH_END.exec(src))) {
    const { callout, math, footnote } = match.groups;
    if (!callout && !math && !footnote) return src;

    const rest = src.slice(match.index);
    if (
      footnote ||
      (callout && calloutExtension.tokenizer(rest)) ||
      (math && mathBlockExtension.tokenizer(rest))
    ) {
      return src.slice(0, match.index);
    }
  }
  return src;
}
