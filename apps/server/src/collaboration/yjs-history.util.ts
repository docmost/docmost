import * as Y from 'yjs';

function isTrailingParagraph(node: Y.XmlElement): boolean {
  if (node.nodeName !== 'paragraph' || node.length !== 0) return false;
  if (node.parent !== node.doc.share.get('default')) return false;
  const next = node.nextSibling;
  return !next || (next instanceof Y.XmlElement && next.nodeName === 'footnotes');
}

function isNonEditingItem(item: Y.Item): boolean {
  if (item.content instanceof Y.ContentFormat) {
    return item.content.key === 'comment';
  }
  if (item.parent instanceof Y.XmlElement && item.parentSub) {
    return (
      item.parentSub === 'id' ||
      (item.parent.nodeName === 'details' && item.parentSub === 'open') ||
      isTrailingParagraph(item.parent)
    );
  }
  if (item.content instanceof Y.ContentType && !item.deleted) {
    const node = item.content.type;
    return node instanceof Y.XmlElement && isTrailingParagraph(node);
  }
  return false;
}

// Inspect only changed items. Reading a text delta walks the whole paragraph.
export function isNonEditingTransaction(transaction: Y.Transaction): boolean {
  const { beforeState, afterState, doc, deleteSet } = transaction;
  for (const [client, end] of afterState) {
    let clock = beforeState.get(client) ?? 0;
    while (clock < end) {
      const item = Y.getItem(doc.store, Y.createID(client, clock));
      if (!(item instanceof Y.Item) || !isNonEditingItem(item)) return false;
      clock += item.length;
    }
  }
  let editing = false;
  Y.iterateDeletedStructs(transaction, deleteSet, (item) => {
    if (item instanceof Y.Item && !isNonEditingItem(item)) editing = true;
  });
  return !editing;
}
