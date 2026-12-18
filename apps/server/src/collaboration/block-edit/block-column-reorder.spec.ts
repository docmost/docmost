import { TiptapTransformer } from '@hocuspocus/transformer';
import type { JSONContent } from '@tiptap/core';
import * as Y from 'yjs';
import { setYjsMark } from '../yjs.util';
import { CollaborationHandler } from '../collaboration.handler';
import { tiptapExtensions } from '../collaboration.util';
import { applyBlockEditsToYDoc } from './block-edit-receipt';
import type { BlockEdit } from './block-edits.types';
import { computeBlockRefs, editableDocument, pageRevision } from './block-refs';

const paragraph = (text: string, bold = false): JSONContent => ({
  type: 'paragraph',
  content: [{ type: 'text', text, ...(bold && { marks: [{ type: 'bold' }] }) }],
});
const row = (type: string, labels: string[]) => ({
  type: 'tableRow',
  content: labels.map((label, i) => ({
    type,
    content: [paragraph(label, i === 1)],
  })),
});
const table = {
  type: 'table',
  content: [
    row('tableHeader', ['Station', 'Owner', 'Duty']),
    row('tableCell', ['Dock', 'Lee', 'Check']),
  ],
};
function document(content: JSONContent[] = [table, paragraph('After')]) {
  return TiptapTransformer.toYdoc(
    { type: 'doc', content },
    'default',
    tiptapExtensions,
  );
}
const read = async (doc: Y.Doc) => {
  const instance = { documents: new Map([['page.test', doc]]) };
  const handlers = new CollaborationHandler().getHandlers(instance as any);
  return editableDocument(await handlers.getPageContent('page.test'));
};
const permute = (ref = 'b1', order = [3, 1, 2]): BlockEdit => ({
  type: 'reorder_columns',
  ref,
  order,
});
const copy = (doc: Y.Doc) => {
  const clone = new Y.Doc();
  Y.applyUpdate(clone, Y.encodeStateAsUpdate(doc));
  return clone;
};
const children = (parent: Y.XmlFragment) => parent.toArray() as Y.XmlElement[];
const bodyCells = (doc: Y.Doc) =>
  children(children(children(doc.getXmlFragment('default'))[0])[1]);
const textOf = (cell: Y.XmlElement) => children(cell)[0].get(0) as Y.XmlText;

describe('reorder_columns on a saved collaborative page', () => {
  it('directs a refused table row rewrite to the structural column edit', async () => {
    const doc = document();
    const before = await read(doc);
    const encoded = Y.encodeStateAsUpdate(doc);
    const ref = computeBlockRefs(before).byNode.get(before.firstChild.child(1));
    const result = applyBlockEditsToYDoc(
      doc,
      [
        {
          type: 'replace',
          ref,
          content: [row('tableCell', ['Check', 'Dock'])],
        },
      ],
      pageRevision(before),
    );
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringMatching(/reorder_columns.*table ref/),
    });
    expect(Y.encodeStateAsUpdate(doc)).toEqual(encoded);
  });
  it('uses the saved table ref when another edit shifts the table, with no invented header for body rows', async () => {
    const doc = document([
      paragraph('Start'),
      { type: 'table', content: [row('tableCell', ['red', 'green', 'blue'])] },
    ]);
    const before = await read(doc);
    const sourceRef = computeBlockRefs(before).byNode.get(before.lastChild);
    const result = applyBlockEditsToYDoc(
      doc,
      [
        { type: 'insert_before', ref: 'b1', content: [paragraph('Intro')] },
        permute(sourceRef),
      ],
      pageRevision(before),
    );
    if (!result.ok) throw new Error(JSON.stringify(result));
    const saved = await read(doc);
    const savedRef = computeBlockRefs(saved).byNode.get(saved.lastChild);
    expect(savedRef).not.toBe(sourceRef);
    expect(result.changes[1]).toEqual({
      operation: 2,
      type: 'reorder_columns',
      refs: [savedRef],
      order: [3, 1, 2],
    });
    expect(result.contentRevision).toBe(pageRevision(saved));
  });

  it('moves a merged cell with all its widths and formatting and rejects a permutation that would reassign its widths', async () => {
    const merged = {
      type: 'tableCell',
      attrs: { colspan: 2, colwidth: [120, 160] },
      content: [paragraph('Shared', true), paragraph('Second line')],
    };
    const doc = document([
      {
        type: 'table',
        content: [
          row('tableHeader', ['One', 'Two', 'Three']),
          {
            type: 'tableRow',
            content: [
              merged,
              { type: 'tableCell', content: [paragraph('Separate')] },
            ],
          },
        ],
      },
    ]);
    const before = await read(doc);
    const original = bodyCells(doc)[0];
    const encoded = Y.encodeStateAsUpdate(doc);
    expect(
      applyBlockEditsToYDoc(
        doc,
        [permute('b1', [2, 1, 3])],
        pageRevision(before),
      ),
    ).toMatchObject({ ok: false, code: 'merged_cell_widths' });
    expect(Y.encodeStateAsUpdate(doc)).toEqual(encoded);
    expect(
      applyBlockEditsToYDoc(
        doc,
        [permute('b1', [3, 1, 2])],
        pageRevision(before),
      ),
    ).toMatchObject({
      ok: true,
      changes: [{ headers: ['Three', 'One', 'Two'] }],
    });
    const updated = (await read(copy(doc))).firstChild.child(1).lastChild;
    expect(updated.attrs.colwidth).toEqual([120, 160]);
    expect(
      updated.content.eq(before.firstChild.child(1).firstChild.content),
    ).toBe(true);
    expect(bodyCells(doc)[0]).toBe(original);
  });

  it('keeps a server-applied multi-cell comment anchored to the visible selection after reload', async () => {
    const start = {
      type: 'paragraph',
      content: [{ type: 'text', text: 'Intro' }, { type: 'hardBreak' }],
    };
    const doc = document([start, table]);
    const before = await read(doc);
    const ref = computeBlockRefs(before).byNode.get(before.lastChild);
    expect(
      applyBlockEditsToYDoc(doc, [permute(ref)], pageRevision(before)).ok,
    ).toBe(true);
    const replica = copy(doc);
    const body = children(children(replica.getXmlFragment('default'))[1])[1];
    const [dock, lee, check] = children(body).map(textOf);
    // Backwards across adjacent visual cells: "Check" then "Dock"; Lee is outside.
    const anchor = Y.createRelativePositionFromTypeIndex(dock, 2);
    const head = Y.createRelativePositionFromTypeIndex(check, 2);
    setYjsMark(
      replica as any,
      replica.getXmlFragment('default'),
      { anchor, head },
      'comment',
      { commentId: 'review' },
    );
    const commented = (text: Y.XmlText) =>
      text
        .toDelta()
        .filter((d) => d.attributes?.comment)
        .map((d) => d.insert)
        .join('');
    expect([commented(check), commented(dock), commented(lee)]).toEqual([
      'eck',
      'Do',
      '',
    ]);
  });
  it.each([true, false])(
    'keeps rich content and unsynced typing in its original cell, reorder delivered first=%s',
    async (orderFirst) => {
      const server = document();
      const base = copy(server);
      const peer = copy(server);
      const cells = bodyCells(server);
      const before = await read(server);
      const result = applyBlockEditsToYDoc(
        server,
        [permute()],
        pageRevision(before),
      );
      expect(result).toMatchObject({
        ok: true,
        changes: [
          {
            type: 'reorder_columns',
            refs: ['b1'],
            order: [3, 1, 2],
            headers: ['Duty', 'Station', 'Owner'],
          },
        ],
      });
      expect(
        bodyCells(server).every((element, i) => element === cells[i]),
      ).toBe(true);
      const saved = await read(copy(server));
      before.firstChild.forEach((row, _pos, r) => {
        for (const [i, source] of [2, 0, 1].entries())
          expect(saved.firstChild.child(r).child(i).eq(row.child(source))).toBe(
            true,
          );
      });
      expect(JSON.stringify(saved.toJSON())).not.toMatch(
        /docmost(Column|Table)/,
      );
      bodyCells(peer).forEach((cell, i) =>
        textOf(cell).insert(0, String(i + 1)),
      );
      const receiver = copy(base);
      for (const writer of orderFirst ? [server, peer] : [peer, server])
        Y.applyUpdate(
          receiver,
          Y.encodeStateAsUpdate(writer, Y.encodeStateVector(base)),
        );
      const final = (await read(receiver)).firstChild.child(1);
      expect(final.children.map((cell) => cell.textContent)).toEqual([
        '3Check',
        '1Dock',
        '2Lee',
      ]);
      expect(final.child(2).firstChild.lastChild.marks[0].type.name).toBe(
        'bold',
      );
    },
  );

  it('can edit the visible column and move a reordered table again, including its saved widths and formatting', async () => {
    const doc = document();
    const run = async (edits: BlockEdit[]) =>
      applyBlockEditsToYDoc(doc, edits, pageRevision(await read(doc)));
    expect((await run([permute()])).ok).toBe(true);
    const current = await read(doc);
    const rowRef = computeBlockRefs(current).byNode.get(
      current.firstChild.child(1),
    );
    expect(
      await run([
        {
          type: 'update_cells',
          ref: rowRef,
          changes: [{ column: 1, oldValue: 'Check', newValue: 'Inspect' }],
        },
      ]),
    ).toMatchObject({
      ok: true,
      updatedCells: [{ column: 1, value: 'Inspect' }],
    });
    const edited = await read(doc);
    const after = computeBlockRefs(edited).byNode.get(edited.lastChild);
    expect(
      (await run([{ type: 'move_after', ref: 'b1', targetRef: after }])).ok,
    ).toBe(true);
    const moved = await read(copy(doc));
    expect(moved.lastChild.eq(edited.firstChild)).toBe(true);
    expect(moved.lastChild.child(1).child(0).textContent).toBe('Inspect');
    const ref = computeBlockRefs(moved).byNode.get(moved.lastChild);
    expect((await run([permute(ref, [2, 3, 1])])).ok).toBe(true);
    expect(
      (await read(doc)).lastChild.child(1).children.map((c) => c.textContent),
    ).toEqual(['Dock', 'Lee', 'Inspect']);
  });

  it('rejects overlapping edits and stale or invalid permutations atomically, and does not write an identity permutation', async () => {
    const doc = document();
    const before = await read(doc);
    const revision = pageRevision(before);
    const original = Y.encodeStateAsUpdate(doc);
    expect(
      applyBlockEditsToYDoc(doc, [permute('b1', [1, 2, 3])], revision),
    ).toMatchObject({ ok: true, contentRevision: revision });
    expect(applyBlockEditsToYDoc(doc, [permute()], 'stale')).toMatchObject({
      code: 'stale_revision',
    });
    expect(
      applyBlockEditsToYDoc(doc, [permute('b1', [2, 1, 1])], revision),
    ).toMatchObject({ code: 'invalid_column_order' });
    const body = before.firstChild.child(1);
    const bodyRef = computeBlockRefs(before).byNode.get(body);
    expect(
      applyBlockEditsToYDoc(
        doc,
        [
          permute(),
          {
            type: 'update_cells',
            ref: bodyRef,
            changes: [{ column: 1, oldValue: 'Dock', newValue: 'X' }],
          },
        ],
        revision,
      ),
    ).toMatchObject({ ok: false, operation: 2 });
    expect(Y.encodeStateAsUpdate(doc)).toEqual(original);
  });

  it('keeps a concurrently inserted column under its own heading', async () => {
    const doc = document();
    const peer = copy(doc);
    const before = await read(doc);
    const rows = children(children(peer.getXmlFragment('default'))[0]);
    rows.forEach((row, i) => {
      const cell = new Y.XmlElement(i === 0 ? 'tableHeader' : 'tableCell');
      const p = new Y.XmlElement('paragraph');
      p.insert(0, [new Y.XmlText(i === 0 ? 'New field' : 'New value')]);
      cell.insert(0, [p]);
      row.insert(1, [cell]);
    });
    expect(
      applyBlockEditsToYDoc(doc, [permute()], pageRevision(before)).ok,
    ).toBe(true);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer));
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    const table = (await read(peer)).firstChild;
    expect((await read(doc)).firstChild.eq(table)).toBe(true);
    const pairs = Object.fromEntries(
      table.firstChild.children.map((cell, i) => [
        cell.textContent,
        table.child(1).child(i).textContent,
      ]),
    );
    expect(pairs).toEqual({
      Station: 'Dock',
      Owner: 'Lee',
      Duty: 'Check',
      'New field': 'New value',
    });
  });

  it('converges on one whole-table order for two simultaneous reorders', async () => {
    const first = document();
    const second = copy(first);
    const initial = await read(first);
    const revision = pageRevision(initial);
    for (const [doc, order] of [
      [first, [3, 1, 2]],
      [second, [2, 3, 1]],
    ] as const)
      expect(
        applyBlockEditsToYDoc(doc, [permute('b1', [...order])], revision).ok,
      ).toBe(true);
    Y.applyUpdate(first, Y.encodeStateAsUpdate(second));
    Y.applyUpdate(second, Y.encodeStateAsUpdate(first));
    const table = (await read(first)).firstChild;
    expect((await read(second)).firstChild.eq(table)).toBe(true);
    const labels = table.firstChild.children.map((c) => c.textContent);
    expect([
      ['Duty', 'Station', 'Owner'],
      ['Owner', 'Duty', 'Station'],
    ]).toContainEqual(labels);
    expect(
      Object.fromEntries(
        labels.map((label, i) => [label, table.child(1).child(i).textContent]),
      ),
    ).toEqual({ Station: 'Dock', Owner: 'Lee', Duty: 'Check' });
  });
});
