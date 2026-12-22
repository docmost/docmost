import type { JSONContent } from '@tiptap/core';
import { TiptapTransformer } from '@hocuspocus/transformer';
import { yDocToProsemirrorJSON } from '@tiptap/y-tiptap';
import type { Page } from '@docmost/db/types/entity.types';
import {
  getPageChildOrder,
  installPageChildOrder,
  isPageOrderAttribute,
  numberPageFootnote,
  withTableLayoutRead,
} from '@docmost/editor-ext';
import * as Y from 'yjs';
import { tiptapExtensions } from './collaboration.util';

export function loadStoredPageYDoc(page: Pick<Page, 'content' | 'ydoc'>): Y.Doc {
  if (!page.ydoc && page.content) {
    return TiptapTransformer.toYdoc(page.content, 'default', tiptapExtensions);
  }
  const doc = new Y.Doc();
  try {
    if (page.ydoc) Y.applyUpdate(doc, page.ydoc);
    return doc;
  } catch (error) {
    doc.destroy();
    throw error;
  }
}

export function readPageYDoc(doc: Y.Doc): JSONContent {
  installPageChildOrder(doc);
  const content = withTableLayoutRead(doc, () =>
    yDocToProsemirrorJSON(doc, 'default'),
  ) as JSONContent;
  // Keep the existing stored mark representation so reading an unedited page
  // produces byte-for-byte equivalent JSON for the persistence equality check.
  function normalizeMarks(node: JSONContent) {
    for (const mark of node.marks ?? []) mark.attrs ??= {};
    node.content?.forEach(normalizeMarks);
  }
  normalizeMarks(content);
  return content;
}

// A new Yjs subtree gets new item IDs. Materialize its current visible order
// when cloning it for an explicit block move instead of carrying old cell IDs.
export function clonePageElement(source: Y.XmlElement): Y.XmlElement {
  const clone = new Y.XmlElement(source.nodeName);
  const order = getPageChildOrder(source);
  const attrs = source.getAttributes();
  numberPageFootnote(source, attrs);
  for (const [key, value] of Object.entries(attrs)) {
    if (!isPageOrderAttribute(source.nodeName, key, value))
      clone.setAttribute(key, value);
  }
  const children = order?.children() ?? source.toArray();
  clone.insert(
    0,
    children.map((child) => {
      if (child instanceof Y.XmlElement) return clonePageElement(child);
      if (child instanceof Y.XmlText) return child.clone();
      throw new Error('Unsupported XML child in page content.');
    }),
  );
  return clone;
}
