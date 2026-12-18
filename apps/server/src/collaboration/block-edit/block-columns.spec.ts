import { type Node, Schema } from '@tiptap/pm/model';
import { TableMap, tableNodes } from '@tiptap/pm/tables';
import { reorderTableColumns } from './block-columns';

const native = tableNodes({
  tableGroup: 'block',
  cellContent: 'block+',
  cellAttributes: { backgroundColor: { default: null } },
});
const schema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*' },
    blockquote: { group: 'block', content: 'block+' },
    text: { group: 'inline' },
    ...native,
    table: { ...native.table, attrs: { id: { default: null } } },
    table_row: { ...native.table_row, attrs: { id: { default: null } } },
  },
  marks: { comment: { attrs: { id: {} } } },
});

const paragraph = (value: string) =>
  schema.node('paragraph', null, value ? schema.text(value) : null);
const cell = (value: string, attrs?: Record<string, unknown>) =>
  schema.node('table_cell', attrs, paragraph(value));
const row = (...cells: Node[]) => schema.node('table_row', null, cells);
const table = (...rows: Node[]) => schema.node('table', null, rows);

function reorder(source: Node, order: number[]) {
  const result = reorderTableColumns(source, order);
  if ('error' in result) throw new Error(result.error);
  return result;
}

describe('reorderTableColumns', () => {
  it('moves the original physical cells, including mixed headers, rich content and widths', () => {
    const marked = schema.text('quoted', [schema.mark('comment', { id: 'c' })]);
    const rich = schema.node('table_cell', { backgroundColor: 'blue' }, [
      paragraph(''),
      schema.node('blockquote', null, schema.node('paragraph', null, marked)),
    ]);
    const header = schema.node(
      'table_header',
      { colwidth: [140] },
      paragraph('H'),
    );
    const first = schema.node('table_row', { id: 'r' }, [
      rich,
      header,
      cell(''),
    ]);
    const body = row(cell('first'), cell('second'), cell('third'));
    const source = schema.node('table', { id: 't' }, [first, body]);
    const result = reorder(source, [3, 1, 2]);

    expect(result.rows).toEqual([
      [2, 0, 1],
      [2, 0, 1],
    ]);
    expect(result.table.sameMarkup(source)).toBe(true);
    expect(result.table.child(0).sameMarkup(first)).toBe(true);
    expect(result.table.child(0).child(0)).toBe(first.child(2));
    expect(result.table.child(0).child(1)).toBe(rich);
    expect(result.table.child(0).child(2)).toBe(header);
    expect(
      result.table.child(1).children.map((node) => node.textContent),
    ).toEqual(['third', 'first', 'second']);
  });

  it('orders around horizontal and vertical spans by their visual columns', () => {
    const spanning = cell('both', { colspan: 2, rowspan: 2 });
    const source = table(
      row(cell('a'), spanning, cell('d')),
      row(cell('e'), cell('h')),
      row(cell('i'), cell('j'), cell('k'), cell('l')),
    );
    const result = reorder(source, [4, 3, 2, 1]);

    expect(result.rows).toEqual([
      [2, 1, 0],
      [1, 0],
      [3, 2, 1, 0],
    ]);
    expect(result.table.child(0).child(1)).toBe(spanning);
    expect(
      result.table.child(1).children.map((node) => node.textContent),
    ).toEqual(['h', 'e']);
    expect(TableMap.get(result.table).problems).toBeNull();
  });

  it('protects unequal widths inside a merged cell, including implicit automatic widths', () => {
    const merged = cell('merged', {
      colspan: 3,
      colwidth: [70, 120, 90],
      backgroundColor: 'blue',
    });
    const partial = cell('partial', { colspan: 3, colwidth: [70] });
    const source = table(
      row(merged),
      row(partial),
      row(cell('a'), cell('b'), cell('c')),
    );
    expect(reorderTableColumns(source, [3, 2, 1])).toMatchObject({
      code: 'merged_cell_widths',
    });
    expect(reorderTableColumns(table(row(partial)), [3, 2, 1])).toMatchObject({
      code: 'merged_cell_widths',
    });
    const equal = cell('equal', { colspan: 2, colwidth: [70, 70] });
    expect(
      reorder(table(row(equal, cell('d'))), [3, 2, 1])
        .table.child(0)
        .child(1),
    ).toBe(equal);
    expect(source.child(0).child(0).attrs.colwidth).toEqual([70, 120, 90]);
    expect(source.child(1).child(0).attrs.colwidth).toEqual([70]);
  });

  it('keeps rows completely covered by rowspans and returns the original table for a no-op', () => {
    const source = table(
      row(cell('a', { rowspan: 2 }), cell('b', { rowspan: 2 })),
      row(),
    );
    const same = reorder(source, [1, 2]);
    expect(same.table).toBe(source);
    expect(same.rows).toEqual([[0, 1], []]);
    const moved = reorder(source, [2, 1]);
    expect(moved.rows).toEqual([[1, 0], []]);
    expect(moved.table.child(1)).toBe(source.child(1));
    expect(TableMap.get(moved.table).problems).toBeNull();
  });

  it('rejects a split inside any merged row without changing the source', () => {
    const source = table(
      row(cell('a'), cell('b'), cell('c')),
      row(cell('ab', { colspan: 2 }), cell('c')),
    );
    const before = source.toJSON();
    expect(reorderTableColumns(source, [1, 3, 2])).toMatchObject({
      code: 'split_merged_cell',
    });
    expect(source.toJSON()).toEqual(before);
  });

  it('rejects a collision between a colspan and a rowspan', () => {
    const source = table(
      row(cell('a'), cell('b', { rowspan: 2 }), cell('c')),
      row(cell('overlaps b', { colspan: 2 })),
    );
    expect(reorderTableColumns(source, [1, 2, 3])).toMatchObject({
      code: 'invalid_table',
    });
  });

  it.each([
    { order: [1, 1] },
    { order: [1] },
    { order: [1, 2, 3] },
    { order: [0, 1] },
    { order: [1, 2.5] },
    { order: [2, 3] },
    { order: ['1', 2] },
    { order: null },
  ])('requires a complete one-based permutation for $order', ({ order }) => {
    expect(
      reorderTableColumns(table(row(cell('a'), cell('b'))), order as number[]),
    ).toMatchObject({ code: 'invalid_column_order' });
  });

  it.each([
    { reason: 'a row ref', target: row(cell('a')) },
    {
      reason: 'a short row',
      target: table(row(cell('a'), cell('b')), row(cell('c'))),
    },
    { reason: 'a zero-width grid', target: table(row()) },
    {
      reason: 'an overlong rowspan',
      target: table(row(cell('a', { rowspan: 2 }), cell('b'))),
    },
    {
      reason: 'a zero colspan',
      target: table(row(cell('a', { colspan: 0 }), cell('b'))),
    },
    {
      reason: 'a fractional rowspan',
      target: table(row(cell('a', { rowspan: 1.5 }), cell('b'))),
    },
  ])('rejects $reason before accepting an identity order', ({ target }) => {
    expect(reorderTableColumns(target, [1, 2])).toMatchObject({
      code: 'invalid_table',
    });
  });
});
