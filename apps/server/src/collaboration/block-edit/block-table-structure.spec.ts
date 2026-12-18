import { TiptapTransformer } from '@hocuspocus/transformer';
import type { JSONContent } from '@tiptap/core';
import { fixTables, TableMap } from '@tiptap/pm/tables';
import { EditorState } from '@tiptap/pm/state';
import * as Y from 'yjs';
import { tiptapExtensions } from '../collaboration.util';
import { readPageYDoc } from '../yjs-page-content';
import { applyBlockEditsToYDoc } from './block-edit-receipt';
import type { BlockEdit } from './block-edits.types';
import { computeBlockRefs, editableDocument, pageRevision } from './block-refs';
import { applyBlockSplices, planBlockEdits } from './block-edits';

const paragraph = (text: string): JSONContent => ({
  type: 'paragraph',
  content: [{ type: 'text', text }],
});
const cell = (text: string, attrs?: Record<string, unknown>): JSONContent => ({
  type: 'tableCell',
  attrs,
  content: [paragraph(text)],
});
const row = (...cells: JSONContent[]): JSONContent => ({
  type: 'tableRow',
  content: cells,
});
const table = (...rows: JSONContent[]): JSONContent => ({
  type: 'table',
  content: rows,
});
const group = (name: string) => [
  row(cell(name, { rowspan: 2 }), cell(name + '1')),
  row(cell(name + '2')),
];
const ordinary = row(cell('Other'), cell('Other field'));

function page(...content: JSONContent[]) {
  const ydoc = TiptapTransformer.toYdoc(
    { type: 'doc', content },
    'default',
    tiptapExtensions,
  );
  const read = () => editableDocument(readPageYDoc(ydoc));
  const before = read();
  const refs = computeBlockRefs(before);
  const ref = (...path: number[]) =>
    refs.byNode.get(path.reduce((node, index) => node.child(index), before));
  const bytes = () => Y.encodeStateAsUpdate(ydoc);
  const edit = (...edits: BlockEdit[]) =>
    applyBlockEditsToYDoc(ydoc, edits, pageRevision(before));
  const reopened = () => {
    const peer = new Y.Doc();
    try {
      Y.applyUpdate(peer, bytes());
      return editableDocument(readPageYDoc(peer));
    } finally {
      peer.destroy();
    }
  };
  function visibleRows(index = 0) {
    const node = reopened().child(index);
    const map = TableMap.get(node);
    expect(map.problems).toBeNull();
    return Array.from({ length: map.height }, (_, r) =>
      map.map
        .slice(r * map.width, (r + 1) * map.width)
        .map((pos) => node.nodeAt(pos).textContent),
    );
  }
  return { ydoc, before, bytes, edit, ref, reopened, visibleRows };
}

describe('table geometry in saved block edits', () => {
  it('rejects an explicitly conflicting width on an inserted row without changing either Yjs operation', () => {
    const p = page(
      table(row(cell('Existing', { colwidth: [120] }))),
      paragraph('Outside'),
    );
    const before = p.bytes();
    expect(
      p.edit(
        {
          type: 'replace_text',
          ref: p.ref(1),
          oldText: 'Outside',
          newText: 'Changed',
        },
        {
          type: 'insert_after',
          ref: p.ref(0, 0),
          content: [row(cell('New', { colwidth: [200] }))],
        },
      ),
    ).toMatchObject({
      ok: false,
      operation: 2,
      error: expect.stringMatching(/width/i),
    });
    expect(p.bytes()).toEqual(before);
    expect(
      fixTables(EditorState.create({ doc: p.reopened() })),
    ).toBeUndefined();
  });

  it('inherits established visual widths for new and retained cells exactly as native table repair does', () => {
    const existing = table(
      row(
        cell('Fixed', { colwidth: [120] }),
        cell('Other', { colwidth: [140] }),
      ),
      row(cell('Legacy', { colspan: 2 })),
    );
    const addition = row(cell('New', { colspan: 2, colwidth: [120, 0] }));
    const p = page(existing);
    const uncorrected = editableDocument({
      type: 'doc',
      content: [table(...existing.content, addition)],
    });
    const oracle = fixTables(EditorState.create({ doc: uncorrected })).doc;
    const liveTable = p.ydoc.getXmlFragment('default').get(0) as Y.XmlElement;
    const retained = (liveTable.get(1) as Y.XmlElement).get(0);
    expect(
      p.edit({ type: 'insert_after', ref: p.ref(0, 1), content: [addition] })
        .ok,
    ).toBe(true);
    expect(p.reopened().eq(oracle)).toBe(true);
    expect(
      fixTables(EditorState.create({ doc: p.reopened() })),
    ).toBeUndefined();
    expect((liveTable.get(1) as Y.XmlElement).get(0)).toBe(retained);
  });

  it('preserves a legacy width conflict on an unrelated structural edit', () => {
    const legacy = table(
      row(cell('First', { colwidth: [120] })),
      row(cell('Second', { colwidth: [200] })),
    );
    const p = page(legacy, paragraph('Outside'));
    expect(
      p.edit({
        type: 'insert_after',
        ref: p.ref(1),
        content: [paragraph('After')],
      }).ok,
    ).toBe(true);
    expect(p.reopened().firstChild.eq(p.before.firstChild)).toBe(true);
  });

  it('refuses a precomputed width plan when the source width changed before applying', () => {
    const p = page(table(row(cell('Header', { colwidth: [120] }))));
    const plan = planBlockEdits(p.before, [
      { type: 'insert_after', ref: p.ref(0, 0), content: [row(cell('Added'))] },
    ]);
    if (!plan.ok) throw new Error(JSON.stringify(plan));
    const fragment = p.ydoc.getXmlFragment('default');
    const header = (
      (fragment.get(0) as Y.XmlElement).get(0) as Y.XmlElement
    ).get(0) as Y.XmlElement;
    header.setAttribute('colwidth', [200] as any);
    const modified = p.bytes();
    expect(applyBlockSplices(fragment, plan.splices)).toBe(false);
    expect(p.bytes()).toEqual(modified);
  });

  it('fills a partial colspan width array without adding an unused trailing width', () => {
    const rows = [
      row(cell('Top', { colspan: 3, colwidth: [90, 120] })),
      row(cell('Bottom', { colspan: 3, colwidth: [90] })),
    ];
    const source = table(...rows);
    const doc = editableDocument({ type: 'doc', content: [source] });
    const expected = fixTables(EditorState.create({ doc })).doc;
    const p = page(paragraph('Outside'));
    expect(
      p.edit({ type: 'append_document', ref: '', content: [source] }).ok,
    ).toBe(true);
    expect(p.reopened().lastChild.eq(expected.firstChild)).toBe(true);
  });

  it.each(
    [['abc'], [NaN], [-4], [2.5], [Infinity], [120, 150]].map((colwidth) => ({
      colwidth,
    })),
  )('rejects malformed column width entries $colwidth', ({ colwidth }) => {
    const p = page(paragraph('Before'));
    const invalid = table(row(cell('A', { colwidth })));
    expect(
      planBlockEdits(p.before, [
        { type: 'append_document', ref: '', content: [invalid] },
      ]),
    ).toMatchObject({
      ok: false,
      error: expect.stringMatching(/width/i),
    });
  });
  it('preserves the schema error for a non-row moved into a table', () => {
    const p = page(paragraph('Outside'), table(ordinary));
    expect(
      p.edit({
        type: 'move_into',
        ref: p.ref(0),
        targetRef: p.ref(1),
        position: 'end',
      }),
    ).toMatchObject({
      ok: false,
      code: 'invalid_operation',
      error: expect.stringMatching(/table cannot contain/i),
    });
  });

  it.each([
    'move continuation',
    'delete origin',
    'delete continuation',
    'insert into merge',
    'insert short row',
  ])('rejects %s before any operation writes to Yjs', (scenario) => {
    const p = page(table(...group('Owner'), ordinary), paragraph('Unrelated'));
    const start = p.ref(0, 0),
      lower = p.ref(0, 1),
      other = p.ref(0, 2);
    const operations: Record<string, BlockEdit> = {
      'move continuation': { type: 'move_after', ref: lower, targetRef: other },
      'delete origin': { type: 'delete', ref: start },
      'delete continuation': { type: 'delete', ref: lower },
      'insert into merge': { type: 'move_after', ref: other, targetRef: start },
      'insert short row': {
        type: 'insert_after',
        ref: other,
        content: [row(cell('Narrow'))],
      },
    };
    const original = p.bytes();
    const result = p.edit(
      {
        type: 'replace_text',
        ref: p.ref(1),
        oldText: 'Unrelated',
        newText: 'Changed',
      },
      operations[scenario],
    );
    expect(result).toMatchObject({
      ok: false,
      operation: 2,
      error: expect.stringMatching(/row|table/i),
    });
    expect(p.bytes()).toEqual(original);
    expect(p.reopened().eq(p.before)).toBe(true);
  });

  it('refuses a rectangular move that would give every continuation a different merged owner', () => {
    const p = page(table(...group('A'), ...group('B'), ...group('C')));
    const original = p.bytes();
    // A1 A2 B1 B2 C1 C2 would become A1 B2 C1 A2 B1 C2, still a valid 2-column table.
    expect(
      p.edit({
        type: 'move_after',
        ref: p.ref(0, 1),
        endRef: p.ref(0, 2),
        targetRef: p.ref(0, 4),
      }),
    ).toMatchObject({
      ok: false,
      error: expect.stringMatching(/merged|rowspan/i),
    });
    expect(p.bytes()).toEqual(original);
  });

  it('moves complete merged groups and ordinary rows while retaining the other rows and cells', () => {
    const p = page(table(...group('A'), ordinary, ...group('B')));
    const liveTable = p.ydoc.getXmlFragment('default').get(0) as Y.XmlElement;
    const untouched = liveTable.get(2) as Y.XmlElement;
    const untouchedCell = untouched.get(1);
    expect(
      p.edit({
        type: 'move_after',
        ref: p.ref(0, 0),
        endRef: p.ref(0, 1),
        targetRef: p.ref(0, 4),
      }).ok,
    ).toBe(true);
    expect(p.visibleRows()).toEqual([
      ['Other', 'Other field'],
      ['B', 'B1'],
      ['B', 'B2'],
      ['A', 'A1'],
      ['A', 'A2'],
    ]);
    expect(liveTable.get(0)).toBe(untouched);
    expect(untouched.get(1)).toBe(untouchedCell);
    const q = page(table(...group('A'), ordinary));
    expect(
      q.edit({ type: 'move_before', ref: q.ref(0, 2), targetRef: q.ref(0, 0) })
        .ok,
    ).toBe(true);
    expect(q.visibleRows()).toEqual([
      ['Other', 'Other field'],
      ['A', 'A1'],
      ['A', 'A2'],
    ]);
  });

  it('moves a complete group into a second table and drops the emptied source table', () => {
    const p = page(table(...group('A')), table(ordinary));
    expect(
      p.edit({
        type: 'move_into',
        ref: p.ref(0, 0),
        endRef: p.ref(0, 1),
        targetRef: p.ref(1),
        position: 'end',
      }).ok,
    ).toBe(true);
    expect(p.reopened().childCount).toBe(1);
    expect(p.visibleRows()).toEqual([
      ['Other', 'Other field'],
      ['A', 'A1'],
      ['A', 'A2'],
    ]);
  });

  it.each(['row', 'row range', 'table', 'document'])(
    'keeps a neighboring row attached to its original owner in a %s replacement',
    (target) => {
      const original = row(cell('First', { rowspan: 2 }), cell('Second'));
      const next = row(cell('First'), cell('Second', { rowspan: 2 }));
      const continuation = row(cell('Detail'));
      const p = page(table(original, continuation));
      const bytes = p.bytes();
      const content = [table(next, continuation)];
      const edits: Record<string, BlockEdit> = {
        row: { type: 'replace', ref: p.ref(0, 0), content: [next] },
        'row range': {
          type: 'replace',
          ref: p.ref(0, 0),
          endRef: p.ref(0, 1),
          content: [next, continuation],
        },
        table: { type: 'replace', ref: p.ref(0), content },
        document: { type: 'replace_document', ref: '', content },
      };
      expect(p.edit(edits[target])).toMatchObject({
        ok: false,
        error: expect.stringMatching(/merged|rowspan/i),
      });
      expect(p.bytes()).toEqual(bytes);
    },
  );

  it('allows an in-place value change to an origin row and an explicit new column in a rectangular replacement', () => {
    const p = page(table(...group('A'), ordinary));
    expect(
      p.edit({
        type: 'replace',
        ref: p.ref(0, 0),
        content: [row(cell('Renamed', { rowspan: 2 }), cell('A1'))],
      }).ok,
    ).toBe(true);
    expect(p.visibleRows()).toEqual([
      ['Renamed', 'A1'],
      ['Renamed', 'A2'],
      ['Other', 'Other field'],
    ]);
    const q = page(table(row(cell('A')), row(cell('B'))));
    expect(
      q.edit({
        type: 'replace',
        ref: q.ref(0),
        content: [
          table(row(cell('A'), cell('One')), row(cell('B'), cell('Two'))),
        ],
      }).ok,
    ).toBe(true);
    expect(q.visibleRows()).toEqual([
      ['A', 'One'],
      ['B', 'Two'],
    ]);
  });

  it('adds and removes complete row groups with valid rowspans and colspans', () => {
    const p = page(table(ordinary, ...group('Old')));
    expect(
      p.edit(
        { type: 'delete', ref: p.ref(0, 1), endRef: p.ref(0, 2) },
        {
          type: 'insert_before',
          ref: p.ref(0, 0),
          content: [row(cell('Wide', { colspan: 2 })), ...group('New')],
        },
      ).ok,
    ).toBe(true);
    expect(p.visibleRows()).toEqual([
      ['Wide', 'Wide'],
      ['New', 'New1'],
      ['New', 'New2'],
      ['Other', 'Other field'],
    ]);
  });

  it('leaves a pre-existing ragged table intact between two unrelated edits', () => {
    const malformed = table(row(cell('One'), cell('Two')), row(cell('Short')));
    const p = page(paragraph('Start'), malformed, paragraph('End'));
    expect(
      p.edit({
        type: 'replace_document',
        ref: '',
        content: [paragraph('New start'), malformed, paragraph('Updated')],
      }).ok,
    ).toBe(true);
    expect(p.reopened().child(1).eq(p.before.child(1))).toBe(true);
    expect(p.reopened().lastChild.textContent).toBe('Updated');
  });

  it('validates a replacement row even when the new cell widths leave its spans unchanged', () => {
    const p = page(table(ordinary));
    const bytes = p.bytes();
    expect(
      p.edit({
        type: 'replace',
        ref: p.ref(0, 0),
        content: [
          row(cell('Other', { colwidth: 'wide' }), cell('Other field')),
        ],
      }),
    ).toMatchObject({ ok: false });
    expect(p.bytes()).toEqual(bytes);
  });

  it.each([
    table(row(cell('One'), cell('Two')), row(cell('Short'))),
    table(row(cell('One', { rowspan: 0 }))),
    table(row(cell('One', { colspan: 1.5 }))),
    table(row(cell('One', { rowspan: 3 })), row()),
    table(row(cell('One', { colspan: Number.MAX_SAFE_INTEGER }))),
    table(row(cell('One', { colspan: 1001 }))),
    table(row(cell('One', { colspan: 700 }), cell('Two', { colspan: 700 }))),
    table(
      row(cell('One'), cell('Shared', { rowspan: 2 }), cell('Three')),
      row(cell('Overlap', { colspan: 2 })),
    ),
  ])(
    'refuses malformed tables nested in newly added document content',
    (candidate) => {
      const doc = editableDocument({
        type: 'doc',
        content: [paragraph('Before')],
      });
      expect(
        planBlockEdits(doc, [
          {
            type: 'append_document',
            ref: '',
            content: [{ type: 'blockquote', content: [candidate] }],
          },
        ]),
      ).toMatchObject({
        ok: false,
        operation: 1,
        error: expect.stringMatching(/table|span/i),
      });
    },
  );

  it('keeps a thousand-column merge and ordinary explicitly authored wide rows editable', () => {
    const before = editableDocument({
      type: 'doc',
      content: [paragraph('Keep')],
    });
    const wide = table(
      row(...Array.from({ length: 1100 }, (_, i) => cell(String(i + 1)))),
    );
    const plan = planBlockEdits(before, [
      {
        type: 'append_document',
        ref: '',
        content: [table(row(cell('Wide merge', { colspan: 1000 }))), wide],
      },
    ]);
    if (!plan.ok) throw new Error(JSON.stringify(plan));
    expect(TableMap.get(plan.doc.child(1)).width).toBe(1000);
    expect(TableMap.get(plan.doc.child(2)).width).toBe(1100);
  });
});
