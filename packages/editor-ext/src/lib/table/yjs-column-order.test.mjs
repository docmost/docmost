import { describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import {
  getTableRowOrder,
  installTableColumnOrder,
  prepareTableRowInsert,
  setTableColumnOrder,
} from './yjs-column-order';

function cell(label) {
  const result = new Y.XmlElement('tableCell');
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [new Y.XmlText(label)]);
  result.insert(0, [paragraph]);
  return result;
}

const tableOf = (doc) => doc.getXmlFragment('default').get(0);
const getRow = (doc) => tableOf(doc).get(1);
const children = (row) => getTableRowOrder(row)?.children() ?? row.toArray();
const textOf = (element) => element.get(0).get(0).toString();
const labels = (row) => children(row).map(textOf);

function page(names) {
  const doc = new Y.Doc({ gc: false });
  const row = new Y.XmlElement('tableRow');
  const table = new Y.XmlElement('table');
  doc.getXmlFragment('default').insert(0, [table]);
  const header = new Y.XmlElement('tableRow');
  table.insert(0, [header, row]);
  header.insert(0, names.map(cell));
  row.insert(0, names.map(cell));
  return { doc, row, cells: row.toArray() };
}

function setOrder(row, cells) {
  const before = children(row);
  const order = cells.map((cell) => before.indexOf(cell) + 1);
  const table = row.parent;
  const header = table.get(0);
  const headerCells = children(header);
  setTableColumnOrder(
    table,
    order,
    new Map([
      [header, order.map((column) => headerCells[column - 1])],
      [row, cells],
    ]),
  );
}

function copy(doc) {
  const replica = new Y.Doc({ gc: false });
  Y.applyUpdate(replica, Y.encodeStateAsUpdate(doc));
  return replica;
}

const permutations = (values) =>
  values.length < 2
    ? [values]
    : values.flatMap((value, i) =>
        permutations(values.filter((_, j) => j !== i)).map((rest) => [
          value,
          ...rest,
        ]),
      );

describe('table column order in Yjs', () => {
  it('writes only changed orders and resolves a restored physical order', () => {
    const {
      doc,
      row,
      cells: [a, b, c],
    } = page(['a', 'b', 'c']);
    const updates = [];
    doc.on('update', (update) => updates.push(update));
    installTableColumnOrder(doc);
    const resolver = doc[Symbol.for('docmost.tableColumnOrder')];
    expect(resolver(doc.getXmlFragment('default'))).toBeUndefined();
    expect(resolver(row)).toBeUndefined();
    setOrder(row, [a, b, c]);
    expect(updates).toHaveLength(0);
    setOrder(row, [c, a, b]);
    const order = resolver(row);
    expect(order.get(0)).toBe(c);
    expect(order.get(3)).toBeUndefined();
    expect(row.get(0)).toBe(a);
    expect(row.get(1)).toBe(b);
    expect(row.get(2)).toBe(c);
    setOrder(row, [c, a, b]);
    expect(updates).toHaveLength(1);
    setOrder(row, [a, b, c]);
    expect(updates).toHaveLength(2);
    expect(labels(row)).toEqual(['a', 'b', 'c']);
    setOrder(row, [a, b, c]);
    expect(updates).toHaveLength(2);
  });

  it('retains offline typing in every moved cell on both peers and a fresh replica', () => {
    const {
      doc,
      row,
      cells: [a, b, c],
    } = page(['a', 'b', 'c']);
    const peer = copy(doc);
    setOrder(row, [c, a, b]);
    for (const element of getRow(peer).toArray())
      element.get(0).get(0).insert(1, '!');
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer));
    Y.applyUpdate(peer, Y.encodeStateAsUpdate(doc));
    for (const replica of [doc, peer, copy(doc)]) {
      expect(labels(getRow(replica))).toEqual(['c!', 'a!', 'b!']);
    }
    expect(children(row)[0]).toBe(c);
  });

  it('anchors offline insertions and skips deleted cells across replicas', () => {
    const {
      doc,
      row,
      cells: [a, b, c, d],
    } = page(['a', 'b', 'c', 'd']);
    const offline = copy(doc);
    const peerRow = getRow(offline);
    const [peerA, peerB] = peerRow.toArray();
    setOrder(row, [c, d, a, b]);
    peerRow.delete(3, 1);
    peerRow.insertAfter(null, [cell('head')]);
    peerRow.insertAfter(peerA, [cell('x'), cell('y')]);
    peerRow.insertAfter(peerB, [cell('z')]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(offline));
    Y.applyUpdate(offline, Y.encodeStateAsUpdate(doc));
    for (const replica of [doc, offline, copy(doc)]) {
      expect(labels(getRow(replica))).toEqual([
        'head',
        'c',
        'a',
        'x',
        'y',
        'b',
        'z',
      ]);
    }
  });

  it('keeps all live cells when stored IDs repeat, disappear or have the wrong type', () => {
    const {
      row,
      cells: [a, b, c, d],
    } = page(['a', 'b', 'c', 'd']);
    setOrder(row, [c, d, a, b]);
    const basis = row.getAttribute('docmostColumnBasis');
    const [cKey, , aKey] = basis.cells;
    row.setAttribute('docmostColumnBasis', {
      ...basis,
      cells: [cKey, null, 'absent', {}, cKey, aKey],
    });
    expect(labels(row)).toEqual(['c', 'd', 'a', 'b']);
    row.setAttribute('docmostColumnBasis', 'unexpected');
    expect(labels(row)).toEqual(['c', 'd', 'a', 'b']);
  });

  it('inserts at any visual boundary without replacing pending order metadata', () => {
    const {
      row,
      cells: [a, b, c],
    } = page(['a', 'b', 'c']);
    setOrder(row, [c, a, b]);
    const attr = row.parent.getAttribute('docmostTableColumns');
    const order = getTableRowOrder(row);
    order.insert(0, [cell('h')]);
    order.insert(2, [cell('x'), cell('y')]);
    order.insert(6, [cell('z')]);
    expect(labels(row)).toEqual(['h', 'c', 'x', 'y', 'a', 'b', 'z']);
    expect(order.get(4)).toBe(a);
    expect(row.parent.getAttribute('docmostTableColumns')).toBe(attr);
  });

  it('deletes only the selected logical cells when their physical indices are apart', () => {
    const {
      row,
      cells: [a, b, c, d, e],
    } = page(['a', 'b', 'c', 'd', 'e']);
    setOrder(row, [c, a, e, b, d]);
    getTableRowOrder(row).delete(1, 2);
    expect(labels(row)).toEqual(['c', 'b', 'd']);
    expect(row.get(0)).toBe(b);
    expect(row.get(1)).toBe(c);
    expect(row.get(2)).toBe(d);
  });

  it('keeps a surviving cell in place when its physical anchor is deleted', () => {
    const {
      doc,
      row,
      cells: [a, b, c],
    } = page(['a', 'b', 'c']);
    setOrder(row, [b, c, a]);
    const unknown = cell('x');
    row.insertAfter(a, [unknown]);
    expect(labels(row)).toEqual(['b', 'c', 'a', 'x']);
    const updates = [];
    doc.on('update', (update) => updates.push(update));
    getTableRowOrder(row).delete(2, 1);
    expect(updates).toHaveLength(1);
    expect(labels(row)).toEqual(['b', 'c', 'x']);
    expect(getTableRowOrder(row).get(2)).toBe(unknown);
  });

  it('validates every supplied cell before writing', () => {
    const {
      doc,
      row,
      cells: [a, b, c],
    } = page(['a', 'b', 'c']);
    setOrder(row, [c, a, b]);
    const before = Y.encodeStateAsUpdate(doc);
    for (const invalid of [
      [a, b],
      [a, a, c],
      [a, b, cell('outside')],
    ]) {
      expect(() => setOrder(row, invalid)).toThrow();
    }
    const order = getTableRowOrder(row);
    expect(() => order.insert(1, [cell('fresh'), a])).toThrow();
    expect(() => order.delete(2, 2)).toThrow();
    expect(Y.encodeStateAsUpdate(doc)).toEqual(before);
  });

  it('reads cell order and deleted elements from the requested snapshot', () => {
    const {
      doc,
      row,
      cells: [a, b, c],
    } = page(['a', 'b', 'c']);
    const original = Y.snapshot(doc);
    setOrder(row, [c, b, a]);
    const reversed = Y.snapshot(doc);
    setOrder(row, [b, c, a]);
    getTableRowOrder(row).delete(1, 1);
    expect(getTableRowOrder(row, original)).toBeUndefined();
    const historical = getTableRowOrder(row, reversed);
    expect(historical.children()[0]).toBe(c);
    expect(historical.children()[1]).toBe(b);
    expect(historical.children([a, c])[0]).toBe(c);
    expect(labels(row)).toEqual(['b', 'a']);
  });

  it("recovers a deleted cell's visual slot on undo and on a fresh replica", () => {
    const {
      doc,
      row,
      cells: [a, b, c],
    } = page(['a', 'b', 'c']);
    setOrder(row, [c, a, b]);
    const undo = new Y.UndoManager(row);
    getTableRowOrder(row).delete(0, 1);
    undo.undo();
    expect(labels(row)).toEqual(['c', 'a', 'b']);
    expect(labels(getRow(copy(doc)))).toEqual(['c', 'a', 'b']);
    undo.redo();
    expect(labels(getRow(copy(doc)))).toEqual(['a', 'b']);
  });

  it('respects a later reset when editing with a previously opened row adapter', () => {
    const {
      row,
      cells: [a, b, c],
    } = page(['a', 'b', 'c']);
    setOrder(row, [c, a, b]);
    const adapter = getTableRowOrder(row);
    setOrder(row, [a, b, c]);
    adapter.delete(1, 1);
    expect(labels(row)).toEqual(['a', 'c']);
  });
});

const newRow = (names) => {
  const row = new Y.XmlElement('tableRow');
  row.insert(0, names.map(cell));
  return row;
};

function tablePage(names) {
  const doc = new Y.Doc();
  const table = new Y.XmlElement('table');
  doc.getXmlFragment('default').insert(0, [table]);
  table.insert(0, [newRow(names)]);
  return { doc, table };
}

function move(table, order, rowOrders = table.toArray().map(() => order)) {
  const rows = new Map(
    table.toArray().map((row, i) => {
      const input = children(row);
      return [row, rowOrders[i].map((column) => input[column - 1])];
    }),
  );
  setTableColumnOrder(table, order, rows);
}

describe('rows created across table permutations', () => {
  it('keeps a newly created row aligned around an inherited rowspan after a width conflict', () => {
    const { doc, table } = tablePage(['a', 'b', 'c', 'd']);
    const span = newRow(['a1', 'b1', 'c1', 'd1']);
    table.insert(1, [span, newRow(['a2', 'c2', 'd2'])]);
    span.get(1).setAttribute('rowspan', 2);
    move(
      table,
      [4, 2, 3, 1],
      [
        [4, 2, 3, 1],
        [4, 2, 3, 1],
        [3, 2, 1],
      ],
    );
    span.get(1).setAttribute('rowspan', 3);
    const born = newRow(['d3', 'c3', 'a3']);
    prepareTableRowInsert(table, [born]);
    table.insert(2, [born]);
    const peer = copy(doc);
    move(
      table,
      [4, 2, 3, 1],
      [
        [4, 2, 3, 1],
        [4, 2, 3, 1],
        [3, 2, 1],
        [3, 2, 1],
      ],
    );
    tableOf(peer)
      .toArray()
      .forEach((row, i) => row.insert(0, [cell('x' + i)]));
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer));
    expect(labels(table.get(0))).toEqual(['x0', 'a', 'b', 'c', 'd']);
    expect(labels(born)).toEqual(['x2', 'a3', 'c3', 'd3']);
  });
  it('aligns disconnected old and newly stamped rows after successive permutations', () => {
    const { doc, table } = tablePage(['a', 'b', 'c']);
    const old = copy(doc);
    const oldTable = tableOf(old);
    oldTable.insert(1, [newRow(['a0', 'b0', 'c0'])]);
    move(table, [3, 1, 2]);
    const recent = copy(doc);
    const recentTable = tableOf(recent);
    const born = newRow(['c1', 'a1', 'b1']);
    prepareTableRowInsert(recentTable, [born]);
    recentTable.insert(1, [born]);
    expect(labels(born)).toEqual(['c1', 'a1', 'b1']);
    move(table, [3, 1, 2]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(old));
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(recent));
    for (const replica of [doc, copy(doc)]) {
      const table = tableOf(replica);
      expect(labels(table.get(0))).toEqual(['b', 'c', 'a']);
      expect(table.toArray().slice(1).map(labels)).toEqual(
        expect.arrayContaining([
          ['b0', 'c0', 'a0'],
          ['b1', 'c1', 'a1'],
        ]),
      );
    }
  });

  it.each([
    {
      permutation: [4, 3, 2, 1],
      headers: ['d', 'c', 'b', 'a'],
      body: ['d0', 'c0', 'ab'],
    },
    {
      permutation: [1, 3, 2, 4],
      headers: ['a', 'b', 'c', 'd'],
      body: ['ab', 'c0', 'd0'],
    },
  ])(
    'keeps late merged values under their headers with $permutation',
    ({ permutation, headers, body }) => {
      const { doc, table } = tablePage(['a', 'b', 'c', 'd']);
      const offline = copy(doc);
      const pending = newRow(['ab', 'c0', 'd0']);
      const peerTable = tableOf(offline);
      peerTable.insert(1, [pending]);
      pending.get(0).setAttribute('colspan', 2);
      move(table, permutation);
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(offline));
      for (const replica of [doc, copy(doc)]) {
        const result = tableOf(replica);
        expect(labels(result.get(0))).toEqual(headers);
        expect(labels(result.get(1))).toEqual(body);
      }
    },
  );

  it.each(['horizontal', 'vertical'])(
    'restores aligned headers after an offline insertion across a %s span',
    (span) => {
      const { doc, table } = tablePage(['a', 'b', 'c']);
      const horizontal = span === 'horizontal';
      const first = newRow(horizontal ? ['ab', 'c0'] : ['a0', 'b0', 'c0']);
      const second = newRow(horizontal ? ['a1', 'b1', 'c1'] : ['a1', 'c1']);
      table.insert(1, [first, second]);
      first
        .get(horizontal ? 0 : 1)
        .setAttribute(horizontal ? 'colspan' : 'rowspan', 2);
      const peer = copy(doc),
        offline = tableOf(peer);
      if (horizontal)
        move(
          table,
          [2, 1, 3],
          [
            [2, 1, 3],
            [1, 2],
            [2, 1, 3],
          ],
        );
      else
        move(
          table,
          [2, 3, 1],
          [
            [2, 3, 1],
            [2, 3, 1],
            [2, 1],
          ],
        );
      offline.get(0).insert(2, [cell('x')]);
      offline.get(1).insert(horizontal ? 1 : 2, [cell('x0')]);
      offline.get(2).insert(horizontal ? 2 : 1, [cell('x1')]);
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(peer));
      expect(labels(table.get(0))).toEqual(['a', 'b', 'x', 'c']);
      expect(labels(table.get(1))).toEqual(
        horizontal ? ['ab', 'x0', 'c0'] : ['a0', 'b0', 'x0', 'c0'],
      );
      expect(labels(table.get(2))).toEqual(
        horizontal ? ['a1', 'b1', 'x1', 'c1'] : ['a1', 'x1', 'c1'],
      );
    },
  );

  it('uses one winning column order when peers disagree about an unchanged merged row', () => {
    const { doc, table } = tablePage(['a', 'b', 'c', 'd']);
    const body = newRow(['ab', 'c0', 'd0']);
    table.insert(1, [body]);
    body.get(0).setAttribute('colspan', 2);
    const loser = copy(doc),
      winner = copy(doc);
    loser.clientID = 1000;
    winner.clientID = 2000;
    move(
      tableOf(loser),
      [2, 1, 4, 3],
      [
        [2, 1, 4, 3],
        [1, 3, 2],
      ],
    );
    move(
      tableOf(winner),
      [2, 1, 3, 4],
      [
        [2, 1, 3, 4],
        [1, 2, 3],
      ],
    );
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(loser));
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(winner));
    expect(labels(table.get(0))).toEqual(['b', 'a', 'c', 'd']);
    expect(labels(table.get(1))).toEqual(['ab', 'c0', 'd0']);
  });

  it('keeps stored widths paired with columns when a late merged row has unequal sizes', () => {
    const { doc, table } = tablePage(['a', 'b', 'c']);
    const offline = copy(doc);
    const merged = newRow(['ab', 'c0']);
    tableOf(offline).insert(1, [merged]);
    merged.get(0).setAttribute('colspan', 2);
    merged.get(0).setAttribute('colwidth', [60, 120]);
    move(table, [3, 2, 1]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(offline));
    expect(labels(table.get(0))).toEqual(['a', 'b', 'c']);
    expect(labels(table.get(1))).toEqual(['ab', 'c0']);
    expect(children(table.get(1))[0].getAttribute('colwidth')).toEqual([
      60, 120,
    ]);
  });

  it('reorders the displayed fallback layout and aligns a second disconnected row', () => {
    const { doc, table } = tablePage(['a', 'b', 'c']);
    const late = copy(doc),
      later = copy(doc);
    tableOf(later).insert(1, [newRow(['a2', 'b2', 'c2'])]);
    const merged = newRow(['a1', 'bc']);
    tableOf(late).insert(1, [merged]);
    merged.get(1).setAttribute('colspan', 2);
    move(table, [3, 1, 2]);
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(late));
    expect(labels(table.get(0))).toEqual(['a', 'b', 'c']);
    const [header, body] = table.toArray();
    const [a, b, c] = children(header),
      [a1, bc] = children(body);
    setTableColumnOrder(
      table,
      [2, 3, 1],
      new Map([
        [header, [b, c, a]],
        [body, [bc, a1]],
      ]),
    );
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(later));
    expect(labels(table.get(0))).toEqual(['b', 'c', 'a']);
    expect(table.toArray().slice(1).map(labels)).toEqual(
      expect.arrayContaining([
        ['bc', 'a1'],
        ['b2', 'c2', 'a2'],
      ]),
    );
  });

  it.each([0, 1, 2, 3, 4])(
    'aligns a row born after a move when another peer adds column %i',
    (at) => {
      const { doc, table } = tablePage(['a', 'b', 'c', 'd']);
      doc.clientID = 100;
      table.insert(1, [newRow(['a1', 'b1', 'c1', 'd1'])]);
      move(table, [3, 1, 2, 4]);
      const row = newRow(['c2', 'a2', 'b2', 'd2']);
      prepareTableRowInsert(table, [row]);
      table.insert(2, [row]);
      const reordered = copy(doc),
        extended = copy(doc);
      reordered.clientID = 2000;
      extended.clientID = 1000;
      move(tableOf(reordered), [1, 2, 4, 3]);
      tableOf(extended)
        .toArray()
        .forEach((r, i) =>
          getTableRowOrder(r).insert(at, [cell(i ? 'x' + i : 'x')]),
        );
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(extended));
      Y.applyUpdate(doc, Y.encodeStateAsUpdate(reordered));
      const headers = labels(table.get(0));
      expect(labels(table.get(1))).toEqual(headers.map((label) => label + '1'));
      expect(labels(table.get(2))).toEqual(headers.map((label) => label + '2'));
    },
  );
});

describe('stored column values from other clients', () => {
  // the order a new row is saved with is the one the table is shown in
  const shownOrder = (table) => {
    const row = new Y.XmlElement('tableRow');
    prepareTableRowInsert(table, [row]);
    table.insert(table.length, [row]);
    const order = row.getAttribute('docmostColumnBasis');
    table.delete(table.length - 1, 1);
    return order;
  };

  it('reads a column span outside the browser limits as one column', () => {
    const { table } = tablePage(['a', 'b']);
    table.setAttribute('docmostTableColumns', [2, 1]);
    for (const span of [5000, 0, -1, 1.5, '2 columns']) {
      table.get(0).get(0).setAttribute('colspan', span);
      expect(shownOrder(table)).toEqual([2, 1]);
      expect(labels(table.get(0))).toEqual(['b', 'a']);
    }
    move(table, [2, 1]);
    expect(labels(table.get(0))).toEqual(['a', 'b']);
  });

  it('ignores a saved row order that does not list each column once', () => {
    const { table } = tablePage(['a', 'b']);
    table.setAttribute('docmostTableColumns', [3, 1, 2]);
    for (const order of [[2, 1.5], [5, 1], [1, 1], ['2', '1'], [-1, -2]]) {
      table.get(0).setAttribute('docmostColumnBasis', order);
      expect(labels(table.get(0))).toEqual(['a', 'b']);
    }
    table.get(0).setAttribute('docmostColumnBasis', [2, 1]);
    expect(labels(table.get(0))).toEqual(['b', 'a']);
  });

  it('reads each row a fixed number of times however long the table is', () => {
    const { table } = tablePage(['a']);
    table.insert(
      1,
      Array.from({ length: 100 }, () => newRow(['x'])),
    );
    table.setAttribute('docmostTableColumns', [2, 1]);
    for (const row of table.toArray())
      row.setAttribute('docmostColumnBasis', [1, 2]);
    const reads = vi.spyOn(table.get(50), 'getAttribute');
    expect(labels(table.get(0))).toEqual(['a']);
    expect(reads.mock.calls.length).toBeLessThan(20);
  });

  it('tries a few saved orders to place a merged cell', () => {
    const { table } = tablePage(['a', 'b', 'c', 'd', 'e']);
    // the merged cell covers columns 1 and 3, which no other row keeps together
    const orders = permutations([1, 2, 3, 4, 5]).filter(
      (order) => Math.abs(order.indexOf(1) - order.indexOf(3)) > 1,
    );
    const rows = orders.map((order) => {
      const row = newRow(['v', 'w', 'x', 'y', 'z']);
      row.setAttribute('docmostColumnBasis', order);
      return row;
    });
    const merged = newRow(['ac', 'x', 'y', 'z']);
    merged.setAttribute('docmostColumnBasis', [1, 3, 2, 4, 5]);
    table.setAttribute('docmostTableColumns', orders[0]);
    table.insert(1, [...rows.slice(0, 5), merged]);
    merged.get(0).setAttribute('colspan', 2);
    expect(shownOrder(table)).toEqual([1, 3, 2, 4, 5]);
    table.insert(1, rows.slice(5));
    expect(shownOrder(table)).toEqual([1, 2, 3, 4, 5]);
  });
});
