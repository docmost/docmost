// Our Markdown export puts a backslash before these characters.
const EXPORT_ESCAPE = /\\([\\`*_[\]+\-=~>.$])/g;

export function mathToHtml(text: string): string {
  // Any other backslash means the formula is plain LaTeX from elsewhere.
  const isPlain = text.replace(EXPORT_ESCAPE, '').includes('\\');
  const latex = isPlain ? text : text.replace(EXPORT_ESCAPE, '$1');

  // The export writes some "<" and ">" as entities already.
  return latex
    .replace(/&(?!#?\w+;)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}
