import { TiptapTransformer } from '@hocuspocus/transformer';
import type { JSONContent } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import * as Y from 'yjs';
import { tiptapExtensions } from '../collaboration.util';
import { readPageYDoc } from '../yjs-page-content';
import { applyBlockEditsToYDoc } from './block-edit-receipt';
import type { BlockEdit } from './block-edits.types';
import { editableDocument, pageRevision } from './block-refs';

const text = (value: string, marks?: JSONContent['marks']): JSONContent => ({
  type: 'text',
  text: value,
  ...(marks && { marks }),
});
const para = (...content: JSONContent[]): JSONContent => ({
  type: 'paragraph',
  content,
});
const reference = (id: string, number: string): JSONContent => ({
  type: 'footnoteReference',
  attrs: { 'data-id': id, referenceNumber: number },
});
const cited = (id: string, number: string) =>
  para(text('Source '), reference(id, number));
const definition = (id: string, number: number, ...content: JSONContent[]) => ({
  type: 'footnote',
  attrs: { 'data-id': id, id: `fn:${number}` },
  content: content.length ? content : [para(text(id, [{ type: 'bold' }]))],
});
const notes = (...content: JSONContent[]): JSONContent => ({
  type: 'footnotes',
  content,
});
const docs: Y.Doc[] = [];
afterEach(() => docs.splice(0).forEach((doc) => doc.destroy()));
const document = (...content: JSONContent[]): Y.Doc => {
  const doc = TiptapTransformer.toYdoc(
    { type: 'doc', content },
    'default',
    tiptapExtensions,
  );
  docs.push(doc);
  return doc;
};
const read = (doc: Y.Doc) => editableDocument(readPageYDoc(doc));
const edit = (doc: Y.Doc, ...edits: BlockEdit[]) =>
  applyBlockEditsToYDoc(doc, edits, pageRevision(read(doc)));
const replica = (doc: Y.Doc) => {
  const peer = new Y.Doc();
  docs.push(peer);
  Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
  return peer;
};

function footnotes(doc: Node) {
  const references: string[][] = [];
  doc.descendants((node) => {
    if (node.type.name === 'footnoteReference')
      references.push([node.attrs['data-id'], node.attrs.referenceNumber]);
  });
  const list = doc.lastChild?.type.name === 'footnotes' ? doc.lastChild : null;
  return {
    references,
    definitions:
      list?.children.map((node) => [
        node.attrs['data-id'],
        node.attrs.id,
        node.textContent,
      ]) ?? [],
  };
}

const twoNotes = () =>
  document(
    cited('A', '1'),
    cited('B', '2'),
    notes(definition('A', 1), definition('B', 2)),
  );

it('renumbers a moved citation and keeps offline edits to both rich definitions in either delivery order', () => {
  const base = twoNotes();
  const clock = Y.encodeStateVector(base);
  const server = replica(base);
  const peer = replica(base);
  const list = peer.getXmlFragment('default').get(2) as Y.XmlElement;
  for (const def of list.toArray() as Y.XmlElement[]) {
    const paragraph = def.get(0) as Y.XmlElement;
    (paragraph.get(0) as Y.XmlText).insert(1, ' reviewed', { bold: {} });
  }
  const result = edit(server, {
    type: 'move_after',
    ref: 'b1',
    targetRef: 'b2',
  });
  expect(result).toMatchObject({
    ok: true,
    contentRevision: pageRevision(read(replica(server))),
    changes: [{ refs: ['b2'], destination: { index: 2 } }],
  });
  const updates = [server, peer].map((doc) =>
    Y.encodeStateAsUpdate(doc, clock),
  );
  for (const delivery of [updates, [...updates].reverse()]) {
    const reopened = replica(base);
    delivery.forEach((update) => Y.applyUpdate(reopened, update));
    const saved = read(reopened);
    expect(footnotes(saved)).toEqual({
      references: [
        ['B', '1'],
        ['A', '2'],
      ],
      definitions: [
        ['B', 'fn:1', 'B reviewed'],
        ['A', 'fn:2', 'A reviewed'],
      ],
    });
    for (const def of saved.lastChild.children)
      expect(
        def.firstChild.firstChild.marks.map((mark) => mark.type.name),
      ).toContain('bold');
  }
});

it('deletes only definitions whose citations disappear, including the final list', () => {
  const doc = document(
    cited('A', '1'),
    cited('B', '2'),
    para(text('Keep')),
    notes(definition('A', 1), definition('B', 2)),
  );
  const list = doc.getXmlFragment('default').get(3) as Y.XmlElement;
  const retained = list.get(1);
  expect(edit(doc, { type: 'delete', ref: 'b1' }).ok).toBe(true);
  expect(footnotes(read(replica(doc)))).toEqual({
    references: [['B', '1']],
    definitions: [['B', 'fn:1', 'B']],
  });
  expect(list.get(0)).toBe(retained);
  expect(edit(doc, { type: 'delete', ref: 'b1' }).ok).toBe(true);
  expect(read(replica(doc)).children.map((node) => node.type.name)).toEqual([
    'paragraph',
  ]);
});

it('keeps the saved receipts for a move into a container and an insertion ahead of an existing citation', () => {
  const doc = document(
    cited('A', '1'),
    { type: 'blockquote', content: [cited('B', '2')] },
    notes(definition('A', 1), definition('B', 2)),
  );
  expect(
    edit(doc, {
      type: 'move_into',
      ref: 'b1',
      targetRef: 'b2',
      position: 'end',
    }),
  ).toMatchObject({
    ok: true,
    changes: [{ refs: ['b3'], destination: { parentRef: 'b1', index: 2 } }],
  });
  const result = edit(doc, {
    type: 'insert_before',
    ref: 'b2',
    content: [cited('C', '17')],
  });
  expect(result).toMatchObject({ ok: true, insertedRefs: [['b2']] });
  const saved = read(replica(doc));
  expect(footnotes(saved)).toEqual({
    references: [
      ['C', '1'],
      ['B', '2'],
      ['A', '3'],
    ],
    definitions: [
      ['C', 'fn:1', ''],
      ['B', 'fn:2', 'B'],
      ['A', 'fn:3', 'A'],
    ],
  });
  expect(saved.lastChild.firstChild.firstChild.type.name).toBe('paragraph');
});

it('removes definitions cited only inside a removed definition', () => {
  const doc = document(
    cited('A', '1'),
    cited('B', '2'),
    notes(
      definition('A', 1, cited('C', '3')),
      definition('B', 2),
      definition('C', 3),
    ),
  );
  expect(edit(doc, { type: 'delete', ref: 'b1' }).ok).toBe(true);
  expect(footnotes(read(replica(doc)))).toEqual({
    references: [['B', '1']],
    definitions: [['B', 'fn:1', 'B']],
  });
});

it('keeps the document editable after deleting its only cited paragraph', () => {
  const doc = document(cited('A', '1'), notes(definition('A', 1)));
  expect(edit(doc, { type: 'delete', ref: 'b1' }).ok).toBe(true);
  const reopened = read(replica(doc));
  expect(
    reopened.children.map((node) => [node.type.name, node.content.size]),
  ).toEqual([['paragraph', 0]]);
});

it('refuses to detach a rich definition while its citation survives', () => {
  const doc = twoNotes();
  const original = Y.encodeStateAsUpdate(doc);
  expect(edit(doc, { type: 'delete', ref: 'b3' })).toMatchObject({
    ok: false,
    error: expect.stringMatching(/footnote/i),
  });
  expect(Y.encodeStateAsUpdate(doc)).toEqual(original);
});

it('protects authored orphan definitions when changing citations and leaves unrelated legacy content editable', () => {
  const doc = document(
    cited('A', '5'),
    para(text('Ordinary')),
    notes(definition('A', 5), definition('orphan', 9)),
  );
  const originalNotes = read(doc).lastChild;
  expect(
    edit(doc, {
      type: 'insert_before',
      ref: 'b2',
      content: [para(text('New'))],
    }).ok,
  ).toBe(true);
  expect(read(doc).lastChild.eq(originalNotes)).toBe(true);
  expect(footnotes(read(doc)).references).toEqual([['A', '5']]);
  const before = Y.encodeStateAsUpdate(doc);
  expect(edit(doc, { type: 'delete', ref: 'b1' })).toMatchObject({
    ok: false,
    error: expect.stringMatching(/footnote/i),
  });
  expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
});

it('rejects a copied citation with the same identity before mutating the page', () => {
  const doc = twoNotes();
  const before = Y.encodeStateAsUpdate(doc);
  expect(
    edit(doc, { type: 'insert_after', ref: 'b1', content: [cited('A', '1')] }),
  ).toMatchObject({
    ok: false,
    error: expect.stringMatching(/footnote/i),
  });
  expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
});

it('attaches a new unique citation to its existing unreferenced rich definition', () => {
  const doc = document(para(text('Body')), notes(definition('A', 7)));
  const list = doc.getXmlFragment('default').get(1) as Y.XmlElement;
  const original = list.get(0);
  expect(
    edit(doc, { type: 'append_document', ref: '', content: [cited('A', '4')] })
      .ok,
  ).toBe(true);
  expect(footnotes(read(replica(doc)))).toEqual({
    references: [['A', '1']],
    definitions: [['A', 'fn:1', 'A']],
  });
  expect(list.get(0)).toBe(original);
});

it.each([false, true])(
  'omits a reconciled-away list from a combined edit receipt (ordinary paragraph %s)',
  (keep) => {
    const list = notes(definition('A', 1));
    const doc = document(
      cited('A', '1'),
      ...(keep ? [para(text('Keep'))] : []),
      list,
    );
    const result = edit(
      doc,
      { type: 'delete', ref: 'b1' },
      { type: 'replace', ref: keep ? 'b3' : 'b2', content: [list] },
    );
    expect(result).toMatchObject({
      ok: true,
      insertedRefs: [[], []],
      contentRevision: pageRevision(read(replica(doc))),
    });
    expect(read(doc).lastChild.type.name).toBe('paragraph');
  },
);

it('renumbers citations in the visual order of reordered table cells', () => {
  const row = {
    type: 'tableRow',
    content: [cited('A', '1'), cited('B', '2')].map((citation) => ({
      type: 'tableCell',
      content: [citation],
    })),
  };
  const doc = document(
    { type: 'table', content: [row] },
    notes(definition('A', 1), definition('B', 2)),
  );
  expect(
    edit(doc, { type: 'reorder_columns', ref: 'b1', order: [2, 1] }).ok,
  ).toBe(true);
  expect(footnotes(read(replica(doc)))).toEqual({
    references: [
      ['B', '1'],
      ['A', '2'],
    ],
    definitions: [
      ['B', 'fn:1', 'B'],
      ['A', 'fn:2', 'A'],
    ],
  });
});
