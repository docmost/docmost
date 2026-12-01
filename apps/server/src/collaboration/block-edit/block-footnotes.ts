import {
  getPageChildOrder,
  setFootnoteOrder,
  withTableLayoutRead,
} from '@docmost/editor-ext';
import { Fragment, Node } from '@tiptap/pm/model';
import * as Y from 'yjs';
import type { FootnoteSplice } from './block-edits.types';

const dataId = (node: Node): string => node.attrs['data-id'];
const validIds = (ids: string[]) =>
  ids.every((key) => typeof key === 'string' && key.trim() !== '') &&
  new Set(ids).size === ids.length;
const same = (a: string[], b: string[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

export function containsFootnotes(node: Node): boolean {
  return (
    node.type.name === 'footnotes' ||
    node.type.name === 'footnoteReference' ||
    node.children.some(containsFootnotes)
  );
}

function referencesIn(node: Node): Node[] {
  const refs: Node[] = [];
  node.descendants((child) => {
    if (child.type.name === 'footnoteReference') refs.push(child);
  });
  return refs;
}

function footnotesIn(doc: Node) {
  const list =
    doc.lastChild?.type.name === 'footnotes' ? doc.lastChild : undefined;
  const definitions = list?.children ?? [];
  const body = doc.children.filter((child) => child !== list);
  const citations = body.flatMap(referencesIn);
  const nested = new Map(
    definitions.map((def) => [dataId(def), referencesIn(def)]),
  );
  const references = citations.concat([...nested.values()].flat());
  return { list, body, definitions, citations, nested, references };
}

// References in the body come first, followed by those inside each linked definition.
function readingOrder(notes: ReturnType<typeof footnotesIn>): string[] {
  const order = notes.citations.map(dataId);
  for (const key of order) {
    for (const nested of notes.nested.get(key) ?? [])
      order.push(dataId(nested));
  }
  return order;
}

function numbered(node: Node, numbers: Map<string, string>): Node {
  if (node.type.name === 'footnoteReference') {
    const referenceNumber = numbers.get(dataId(node));
    return node.attrs.referenceNumber === referenceNumber
      ? node
      : node.type.create(
          { ...node.attrs, referenceNumber },
          node.content,
          node.marks,
        );
  }
  let children: Node[] | undefined;
  node.forEach((child, _, index) => {
    const updated = numbered(child, numbers);
    if (updated !== child) {
      children ??= node.children.slice();
      children[index] = updated;
    }
  });
  return children ? node.copy(Fragment.fromArray(children)) : node;
}

export function planFootnotes(
  before: Node,
  after: Node,
): { doc: Node; splice: FootnoteSplice } | string | undefined {
  if (
    after.children.slice(0, -1).some((child) => child.type.name === 'footnotes')
  )
    return;
  const old = footnotesIn(before);
  const next = footnotesIn(after);
  const original = {
    references: old.references.map(dataId),
    definitions: old.definitions.map(dataId),
  };
  const nextReferences = next.references.map(dataId);
  const nextDefinitions = next.definitions.map(dataId);
  // Leave existing legacy data alone on an unrelated structural edit.
  if (
    same(original.references, nextReferences) &&
    same(original.definitions, nextDefinitions) &&
    old.references.every(
      (ref, i) =>
        ref.attrs.referenceNumber === next.references[i].attrs.referenceNumber,
    ) &&
    old.definitions.every(
      (def, i) => def.attrs.id === next.definitions[i].attrs.id,
    )
  )
    return;

  if (
    ![
      original.references,
      original.definitions,
      nextReferences,
      nextDefinitions,
    ].every(validIds)
  )
    return 'Each footnote reference and definition needs a unique data-id before changing citations.';
  const previouslyCited = new Set(readingOrder(old));
  const order = readingOrder(next);
  const definitions = new Map(
    next.definitions.map((def) => [dataId(def), def]),
  );
  const numbers = new Map(order.map((key, i) => [key, String(i + 1)]));
  const orphan = (key: string) =>
    !previouslyCited.has(key) && !numbers.has(key);
  if (original.definitions.some(orphan) || nextDefinitions.some(orphan))
    return 'This change would leave an authored footnote definition without a unique citation. Resolve its data-id in the editor first.';
  if (
    original.definitions.some(
      (key) => numbers.has(key) && !definitions.has(key),
    )
  )
    return 'Remove the footnote citation together with its definition to preserve the linked text.';

  const { paragraph, footnote, footnotes } = after.type.schema.nodes;
  const children = next.body.map((node) => numbered(node, numbers));
  const fill = !children.length && !order.length && !!old.citations.length;
  if (fill) children.push(paragraph.create());
  if (order.length) {
    const ordered = order.map((key) => {
      const def = definitions.get(key);
      const attrs = {
        ...def?.attrs,
        'data-id': key,
        id: `fn:${numbers.get(key)}`,
      };
      return footnote.create(
        attrs,
        def ? numbered(def, numbers).content : paragraph.create(),
        def?.marks,
      );
    });
    children.push(
      (next.list ?? footnotes.create()).copy(Fragment.fromArray(ordered)),
    );
  }
  const doc = after.copy(Fragment.fromArray(children));
  return doc.eq(after)
    ? undefined
    : {
        doc,
        splice: {
          path: [],
          footnotes: { original, order, fill },
          expected: [],
        },
      };
}

function sharedReferences(fragment: Y.XmlFragment): Y.XmlElement[] {
  const refs: Y.XmlElement[] = [];
  function collect(parent: Y.XmlFragment) {
    for (const node of getPageChildOrder(parent)?.children() ??
      parent.toArray()) {
      if (!(node instanceof Y.XmlElement)) continue;
      if (node.nodeName === 'footnoteReference') refs.push(node);
      else collect(node);
    }
  }
  withTableLayoutRead(fragment.doc, () => collect(fragment));
  return refs;
}

const footer = (fragment: Y.XmlFragment) => {
  const last = fragment.length ? fragment.get(fragment.length - 1) : undefined;
  return last instanceof Y.XmlElement && last.nodeName === 'footnotes'
    ? last
    : undefined;
};

export function prepareFootnotes(
  fragment: Y.XmlFragment,
  { original, order, fill }: FootnoteSplice['footnotes'],
) {
  const references = sharedReferences(fragment).map((ref) =>
    ref.getAttribute('data-id'),
  );
  const list = footer(fragment);
  const defs = list
    ? (getPageChildOrder(list)?.children() ?? list.toArray())
    : [];
  if (
    !same(references, original.references) ||
    !same(
      defs.map((def) => (def as Y.XmlElement).getAttribute('data-id')),
      original.definitions,
    )
  )
    return;

  const numbers = new Map(order.map((key, i) => [key, String(i + 1)]));
  return () => {
    let list = footer(fragment);
    if (!order.length) {
      if (list) fragment.delete(fragment.length - 1, 1);
      if (fill) fragment.insert(0, [new Y.XmlElement('paragraph')]);
      return;
    }
    if (!list) {
      list = new Y.XmlElement('footnotes');
      fragment.insert(fragment.length, [list]);
    }
    const retained = new Map<string, Y.XmlElement>();
    const physical = list.toArray() as Y.XmlElement[];
    for (let i = physical.length - 1; i >= 0; i--) {
      const key = physical[i].getAttribute('data-id');
      if (numbers.has(key)) retained.set(key, physical[i]);
      else list.delete(i, 1);
    }
    for (const key of order) {
      let def = retained.get(key);
      if (!def) {
        def = new Y.XmlElement('footnote');
        def.setAttribute('data-id', key);
        def.insert(0, [new Y.XmlElement('paragraph')]);
        list.push([def]);
      }
      const anchor = `fn:${numbers.get(key)}`;
      if (def.getAttribute('id') !== anchor) def.setAttribute('id', anchor);
    }
    setFootnoteOrder(list, order);
    for (const ref of sharedReferences(fragment)) {
      const number = numbers.get(ref.getAttribute('data-id'));
      if (ref.getAttribute('referenceNumber') !== number)
        ref.setAttribute('referenceNumber', number);
    }
  };
}
