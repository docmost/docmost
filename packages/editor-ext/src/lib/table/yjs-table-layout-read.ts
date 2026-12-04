import type * as Y from 'yjs';
import type { FootnoteLayout } from '../footnotes/yjs-footnote-layout';

export type TableLayout = {
  columns: number[];
  rows?: Map<Y.XmlElement, Y.XmlElement[]>;
};

const reads = new WeakMap<
  Y.Doc,
  {
    tables: WeakMap<Y.XmlElement, TableLayout>;
    footnotes: WeakMap<Y.XmlElement, FootnoteLayout>;
  }
>();

/** Reuse a table's layout during a synchronous, read-only traversal of the document. */
export function withTableLayoutRead<T>(doc: Y.Doc, read: () => T): T {
  if (reads.has(doc)) return read();
  reads.set(doc, { tables: new WeakMap(), footnotes: new WeakMap() });
  try {
    return read();
  } finally {
    reads.delete(doc);
  }
}

export function tableLayoutReadCache(doc: Y.Doc) {
  return reads.get(doc)?.tables;
}

export function footnoteLayoutReadCache(doc: Y.Doc) {
  return reads.get(doc)?.footnotes;
}
