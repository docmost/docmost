// Older Markdown exports put a backslash before these characters.
const EXPORT_ESCAPE = /\\([\\`*_[\]+\-=~>.$])/g;

// Our export adds this after a formula that would be taken for an older one.
export const TEX_MARK = '<!-- tex -->';

export function mathToHtml(text: string, hasMark = false): string {
  // Older exports have no line break or other backslash in a formula.
  const isPlain =
    hasMark ||
    text.includes('\n') ||
    text.replace(EXPORT_ESCAPE, '').includes('\\');
  const latex = isPlain ? text : text.replace(EXPORT_ESCAPE, '$1');

  // Older exports write some "<" and ">" as entities already.
  return latex
    .replace(hasMark ? /&/g : /&(?!#?\w+;)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function needsTexMark(latex: string): boolean {
  return mathToHtml(latex) !== mathToHtml(latex, true);
}
