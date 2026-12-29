import { BadRequestException } from '@nestjs/common';
import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import {
  defaultDecodeCursor,
  defaultEncodeCursor,
  executeWithCursorPagination,
} from './cursor-pagination';

const FIELDS = ['position', 'id'] as any;
const encode = (text: string) =>
  Buffer.from(text, 'utf8').toString('base64url');

describe('defaultDecodeCursor', () => {
  it('reads back what defaultEncodeCursor wrote', () => {
    const cursor = defaultEncodeCursor([
      ['position', 'a00001'],
      ['id', 'x'],
    ] as any);
    expect(defaultDecodeCursor(cursor, FIELDS)).toEqual({
      position: 'a00001',
      id: 'x',
    });
  });

  it.each([
    ['a field is missing', encode('position=a00001')],
    ['a field is extra', encode('position=a00001&id=x&more=1')],
    ['a field has another name', encode('position=a00001&other=x')],
    ['the fields are in another order', encode('id=x&position=a00001')],
    ['the text is not a cursor', 'not-a-cursor'],
    ['the text is empty', ''],
  ])('refuses a cursor when %s', (_label, cursor) => {
    expect(() => defaultDecodeCursor(cursor, FIELDS)).toThrow(
      new BadRequestException('Invalid cursor'),
    );
  });
});

// Keep the pagination implementation real and stub only the external query result.
async function stubDb(rows: object[]) {
  const driver = new DummyDriver();
  const connection = await driver.acquireConnection();
  const executeQuery = jest
    .spyOn(connection, 'executeQuery')
    .mockResolvedValue({ rows });
  jest.spyOn(driver, 'acquireConnection').mockResolvedValue(connection);
  const db = new Kysely<any>({
    dialect: {
      createAdapter: () => new PostgresAdapter(),
      createDriver: () => driver,
      createIntrospector: (d) => new PostgresIntrospector(d),
      createQueryCompiler: () => new PostgresQueryCompiler(),
    },
  });
  return { db, executeQuery };
}

describe('backwards cursor pagination metadata', () => {
  async function backwards(rows: number[], before: number) {
    // The database returns descending rows for a beforeCursor request.
    const { db } = await stubDb(
      rows.map((id) => ({ id: String(id), position: `a${id}` })),
    );
    try {
      return await executeWithCursorPagination(
        db.selectFrom('rows').selectAll(),
        {
          perPage: 2,
          beforeCursor: defaultEncodeCursor([
            ['position', `a${before}`],
            ['id', String(before)],
          ] as any),
          fields: [
            { expression: 'position', direction: 'asc' },
            { expression: 'id', direction: 'asc' },
          ],
          parseCursor: (cursor) => cursor,
        },
      );
    } finally {
      await db.destroy();
    }
  }

  it('offers both directions when another earlier page exists', async () => {
    const result = await backwards([4, 3, 2], 5);
    expect(result.items.map((row) => row.id)).toEqual(['3', '4']);
    expect(result.meta).toMatchObject({ hasPrevPage: true, hasNextPage: true });
    expect(defaultDecodeCursor(result.meta.prevCursor!, FIELDS)).toEqual({
      position: 'a3',
      id: '3',
    });
    expect(defaultDecodeCursor(result.meta.nextCursor!, FIELDS)).toEqual({
      position: 'a4',
      id: '4',
    });
  });

  it('offers a forward cursor after returning to the first page', async () => {
    const result = await backwards([2, 1], 3);
    expect(result.items.map((row) => row.id)).toEqual(['1', '2']);
    expect(result.meta).toMatchObject({
      hasPrevPage: false,
      hasNextPage: true,
      prevCursor: null,
    });
    expect(defaultDecodeCursor(result.meta.nextCursor!, FIELDS)).toEqual({
      position: 'a2',
      id: '2',
    });
  });
});

describe('timestamp sort keys', () => {
  async function paginate(rows: object[], cursor?: string) {
    const { db, executeQuery } = await stubDb(rows);
    try {
      const result = await executeWithCursorPagination(
        db.selectFrom('rows').select(['id', 'updatedAt']),
        {
          perPage: 1,
          cursor,
          fields: [
            { expression: 'updatedAt', direction: 'desc' },
            { expression: 'id', direction: 'desc' },
          ],
          parseCursor: (cursor) => ({
            updatedAt: new Date(cursor.updatedAt),
            id: cursor.id,
          }),
        },
      );
      return { result, sql: executeQuery.mock.calls[0][0].sql };
    } finally {
      await db.destroy();
    }
  }
  const cursorAt = (updatedAt: string) =>
    encode(new URLSearchParams({ updatedAt, id: 'x' }).toString());

  it('writes the microseconds into the cursor and not into the rows', async () => {
    const row = { id: 'b', updatedAt: new Date('2026-05-01T10:00:00.570Z') };
    const { result } = await paginate([
      { ...row, $updatedAt: '2026-05-01 10:00:00.570935+00' },
      { ...row, $updatedAt: '2026-05-01 10:00:00.570934+00', id: 'a' },
    ]);
    expect(result.items).toEqual([row]);
    expect(
      defaultDecodeCursor(result.meta.nextCursor!, ['updatedAt', 'id'] as any),
    ).toEqual({ updatedAt: '2026-05-01 10:00:00.570935+00', id: 'b' });
  });

  it.each([
    ['2026-05-01 10:00:00.570935+00', '2026-05-01T10:00:00.570935Z'],
    ['2026-05-01 15:30:00.57093+05:30', '2026-05-01T10:00:00.57093Z'],
    ['2026-05-01 10:00:00+00', '2026-05-01T10:00:00.000Z'],
    // written before cursors had microseconds
    ['2026-05-01T10:00:00.570Z', '2026-05-01T10:00:00.570Z'],
  ])('compares with the exact time of a cursor at %s', async (text, time) => {
    const { sql } = await paginate([], cursorAt(text));
    expect(sql).toContain(
      `("updatedAt" < '${time}' or ("updatedAt" = '${time}' and "id" < $1))`,
    );
  });

  it('refuses a cursor with an unreadable time', async () => {
    await expect(paginate([], cursorAt('junk'))).rejects.toThrow(
      new BadRequestException('Invalid cursor'),
    );
  });
});
