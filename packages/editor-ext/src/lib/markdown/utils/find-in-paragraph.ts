import { TokenizerThis } from 'marked';

// A paragraph goes no further than the first blank line, heading or code block.
const PARAGRAPH_END =
  /\n(?= *\n| {0,3}(?:#{1,6}\s|`{3,}[^`\n]*\n|~{3,}[^\n]*\n))/;

// For the start() of a block, which marked calls before every paragraph with all the text that is left.
export function findInParagraph(
  { lexer }: TokenizerThis,
  src: string,
  pattern: RegExp,
): number {
  // marked reads the text of a list item line by line, so nothing has to be found there
  if (!lexer.state.top) return -1;

  const end = src.search(PARAGRAPH_END);
  return (end === -1 ? src : src.slice(0, end)).search(pattern);
}
