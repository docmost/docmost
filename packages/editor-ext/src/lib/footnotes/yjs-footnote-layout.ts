import * as Y from 'yjs';
import { footnoteLayoutReadCache } from '../table/yjs-table-layout-read';

export const footnoteOrderAttribute = 'docmostFootnoteOrder';
type RowOrder = (
  row: Y.XmlFragment,
  snapshot?: Y.Snapshot,
) => { children(): Y.XmlElement[] } | undefined;
export type FootnoteLayout = {
  targets: Y.XmlElement[];
  ordered?: Y.XmlElement[];
  numbers?: Map<Y.XmlElement, string>;
};

function attr(node: Y.XmlElement, key: string, snapshot?: Y.Snapshot) {
  return snapshot
    ? Y.typeMapGetSnapshot(node, key, snapshot)
    : node.getAttribute(key);
}

function children(node: Y.XmlFragment, snapshot?: Y.Snapshot) {
  return snapshot ? Y.typeListToArraySnapshot(node, snapshot) : node.toArray();
}

function listFor(
  node: Y.XmlFragment,
  snapshot?: Y.Snapshot,
): Y.XmlElement | undefined {
  while (node.parent instanceof Y.XmlFragment) node = node.parent;
  const last = snapshot
    ? children(node, snapshot).at(-1)
    : node.length
      ? node.get(node.length - 1)
      : undefined;
  if (
    last instanceof Y.XmlElement &&
    last.nodeName === 'footnotes' &&
    Array.isArray(attr(last, footnoteOrderAttribute, snapshot))
  )
    return last;
}

// Derive the numbering from the joined document. Offline clients may have
// assigned the same number to different citations or inserted a new definition.
function computeLayout(
  list: Y.XmlElement,
  rowOrder: RowOrder,
  snapshot?: Y.Snapshot,
): FootnoteLayout {
  function collect(parent: Y.XmlFragment, refs: Y.XmlElement[]) {
    const ordered =
      (parent as Y.XmlElement).nodeName === 'tableRow' &&
      rowOrder(parent, snapshot);
    for (const child of ordered
      ? ordered.children()
      : children(parent, snapshot)) {
      if (!(child instanceof Y.XmlElement) || child === list) continue;
      if (child.nodeName === 'footnoteReference') refs.push(child);
      else collect(child, refs);
    }
  }
  const body: Y.XmlElement[] = [];
  if (!(list.parent instanceof Y.XmlFragment)) return { targets: [list] };
  collect(list.parent, body);
  const targets = [...body, list];
  const defs = new Map<string, Y.XmlElement>();
  const nested = new Map<string, Y.XmlElement[]>();
  let valid = true;
  for (const def of children(list, snapshot)) {
    if (!(def instanceof Y.XmlElement) || def.nodeName !== 'footnote')
      return { targets };
    const key = attr(def, 'data-id', snapshot);
    const refs: Y.XmlElement[] = [];
    collect(def, refs);
    targets.push(def);
    for (const ref of refs) targets.push(ref);
    if (typeof key !== 'string' || !key.trim() || defs.has(key)) {
      valid = false;
      continue;
    }
    defs.set(key, def);
    nested.set(key, refs);
  }
  if (!valid) return { targets };
  const ordered: Y.XmlElement[] = [];
  const numbers = new Map<Y.XmlElement, string>();
  for (const ref of body) {
    const key = attr(ref, 'data-id', snapshot);
    if (typeof key !== 'string') return { targets };
    const def = defs.get(key);
    if (!def || numbers.has(def)) return { targets };
    ordered.push(def);
    const number = String(ordered.length);
    numbers.set(ref, number);
    numbers.set(def, number);
    for (const child of nested.get(key)) body.push(child);
  }
  return ordered.length === defs.size
    ? { targets, ordered, numbers }
    : { targets };
}

const liveCaches = new WeakMap<
  Y.Doc,
  { lists: WeakMap<Y.XmlElement, FootnoteLayout> }
>();
const snapshots = new WeakMap<
  Y.Snapshot,
  WeakMap<Y.XmlElement, FootnoteLayout>
>();

function affectsOrder(node: Y.AbstractType<any>, keys: Set<string | null>) {
  if (!(node instanceof Y.XmlFragment)) return false;
  if (keys.has(null)) return true;
  if (!(node instanceof Y.XmlElement)) return false;
  if (node.nodeName === 'footnotes') return keys.has(footnoteOrderAttribute);
  if (node.nodeName === 'footnote' || node.nodeName === 'footnoteReference')
    return keys.has('data-id');
  return (
    node.nodeName === 'table' ||
    node.nodeName === 'tableRow' ||
    node.nodeName === 'tableHeader' ||
    node.nodeName === 'tableCell'
  );
}

function layoutChanged(changed: Y.Transaction['changed']) {
  for (const [node, keys] of changed) if (affectsOrder(node, keys)) return true;
  return false;
}

export function footnoteLayout(
  list: Y.XmlElement,
  rowOrder: RowOrder,
  snapshot?: Y.Snapshot,
): FootnoteLayout {
  let cache: WeakMap<Y.XmlElement, FootnoteLayout>;
  if (snapshot) {
    cache = snapshots.get(snapshot);
    if (!cache) {
      cache = new WeakMap();
      snapshots.set(snapshot, cache);
    }
  } else if (
    list.doc._transaction &&
    layoutChanged(list.doc._transaction.changed)
  ) {
    cache = footnoteLayoutReadCache(list.doc);
    if (!cache) return computeLayout(list, rowOrder);
  } else {
    let live = liveCaches.get(list.doc);
    if (!live) {
      live = { lists: new WeakMap() };
      liveCaches.set(list.doc, live);
      list.doc.on('beforeObserverCalls', (transaction) => {
        if (layoutChanged(transaction.changed)) live.lists = new WeakMap();
      });
    }
    cache = live.lists;
  }
  let result = cache.get(list);
  if (!result) {
    result = computeLayout(list, rowOrder, snapshot);
    cache.set(list, result);
  }
  return result;
}

export function numberFootnote(
  node: Y.XmlElement,
  attrs: Record<string, unknown>,
  rowOrder: RowOrder,
  snapshot?: Y.Snapshot,
) {
  const list = listFor(node, snapshot);
  const number =
    list && footnoteLayout(list, rowOrder, snapshot).numbers?.get(node);
  if (!number) return;
  if (node.nodeName === 'footnote') attrs.id = `fn:${number}`;
  else attrs.referenceNumber = number;
}

export function invalidateFootnotes(
  changed: Map<Y.AbstractType<any>, Set<string | null>>,
  invalidate: (node: Y.XmlElement) => void,
  rowOrder: RowOrder,
) {
  const lists = new Set<Y.XmlElement>();
  for (const [node, keys] of changed) {
    if (!affectsOrder(node, keys)) continue;
    const list = listFor(node as Y.XmlFragment);
    if (list) lists.add(list);
  }
  const seen = new Set<Y.XmlElement>();
  for (const list of lists) {
    for (let node of footnoteLayout(list, rowOrder).targets) {
      while (node instanceof Y.XmlElement && !seen.has(node)) {
        seen.add(node);
        invalidate(node);
        node = node.parent as Y.XmlElement;
      }
    }
  }
}
