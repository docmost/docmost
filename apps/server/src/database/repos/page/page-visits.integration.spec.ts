import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import { up as createVisitTable } from '../../migrations/20261228T181828-page-visits';
import type { DbInterface } from '../../types/db.interface';
import { SpaceMemberRepo } from '../space/space-member.repo';
import { PagePermissionRepo } from './page-permission.repo';
import { PageRepo } from './page.repo';

const databaseUrl = process.env.TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)('recent page visits in PostgreSQL', () => {
  let db: Kysely<DbInterface>;
  let repo: PageRepo;
  const schema = `visits_${randomUUID().replaceAll('-', '')}`;
  const workspaceId = randomUUID();
  const spaceId = randomUUID();
  const member = randomUUID();
  const other = randomUUID();
  const ids = Array.from({ length: 30 }, () => randomUUID());

  beforeAll(async () => {
    db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({
        postgres: postgres(databaseUrl, {
          connection: { search_path: `${schema},public`, lock_timeout: 2000 },
          onnotice: () => {},
        }),
      }),
      plugins: [new CamelCasePlugin()],
    });
    // Isolate the global cleanup query from other tests' visits.
    await db.schema.createSchema(schema).execute();
    await createVisitTable(db);
    repo = new PageRepo(
      db,
      new SpaceMemberRepo(db, null, null, null),
      null,
      new PagePermissionRepo(db, null, null),
    );
    await db
      .insertInto('workspaces')
      .values({ id: workspaceId, name: 'Visits' })
      .execute();
    await db
      .insertInto('users')
      .values(
        [member, other].map((id) => ({
          id, workspaceId, email: `${id}@example.test`,
        })),
      )
      .execute();
  });

  beforeEach(async () => {
    await db
      .insertInto('spaces')
      .values({ id: spaceId, workspaceId, slug: 'docs', name: 'Docs' })
      .execute();
    await db
      .insertInto('spaceMembers')
      .values([member, other].map((userId) => ({ spaceId, userId, role: 'reader' })))
      .execute();
    await db
      .insertInto('pages')
      .values(ids.map((id) => ({ id, slugId: id, workspaceId, spaceId })))
      .execute();
  });

  afterEach(async () => {
    await db.deleteFrom('spaces').where('id', '=', spaceId).execute();
  });

  afterAll(async () => {
    await db.schema.dropSchema(schema).cascade().execute();
    await db.deleteFrom('workspaces').where('id', '=', workspaceId).execute();
    await db.destroy();
  });

  const visit = (id: string) => repo.recordPageVisit(member, workspaceId, id);
  const recent = () => repo.getRecentlyViewedPages(member, workspaceId);
  const stored = () =>
    db.selectFrom('pageVisits').select('pageId').where('userId', '=', member).execute();
  const seedOldVisits = () =>
    db
      .insertInto('pageVisits')
      .values(
        ids.map((pageId, i) => ({
          userId: member,
          pageId,
          visitedAt: new Date(i * 1000),
        })),
      )
      .execute();

  it('promotes revisits and defers eviction until cleanup', async () => {
    await repo.recordPageVisit(other, workspaceId, ids[1]);
    for (const id of ids.slice(0, 25)) await visit(id);
    await visit(ids[0]);
    await visit(ids[25]);

    const expected = [ids[25], ids[0], ...ids.slice(2, 25).reverse()];
    expect((await recent()).map((p) => p.id)).toEqual(expected);
    expect(await stored()).toHaveLength(26);
    await repo.trimPageVisits();
    expect(await stored()).toHaveLength(25);
    expect((await recent()).map((p) => p.id)).toEqual(expected);
    expect(await repo.getRecentlyViewedPages(other, workspaceId)).toMatchObject([
      { id: ids[1], visitedAt: expect.any(Date), space: { id: spaceId, slug: 'docs' } },
    ]);
  });

  it('limits results when tabs record visits concurrently', async () => {
    await Promise.all(ids.map(visit));
    expect(await stored()).toHaveLength(30);
    expect(await recent()).toHaveLength(25);
    await repo.trimPageVisits();
    expect(await stored()).toHaveLength(25);
  });

  it('skips inactive users until they revisit a page', async () => {
    const since = await repo.trimPageVisits();
    expect(since).toBeInstanceOf(Date);
    await seedOldVisits();

    expect((await recent()).map((page) => page.id)).toEqual(
      ids.slice(5).reverse(),
    );

    await repo.recordPageVisit(other, workspaceId, ids[1]);
    const nextSince = await repo.trimPageVisits(since);
    expect(await stored()).toHaveLength(30);
    await visit(ids[0]);
    await repo.trimPageVisits(nextSince);
    expect(await stored()).toHaveLength(25);
    expect((await recent()).map((page) => page.id)).toEqual([
      ids[0],
      ...ids.slice(6).reverse(),
    ]);
  });

  it('catches up after downtime and breaks timestamp ties like recent pages', async () => {
    await db
      .insertInto('pageVisits')
      .values(ids.map((pageId) => ({ userId: member, pageId, visitedAt: new Date(0) })))
      .execute();
    const expected = await recent();
    await repo.trimPageVisits();
    expect(await stored()).toHaveLength(25);
    expect(await recent()).toEqual(expected);
  });

  it('skips an old visit locked by another worker', async () => {
    await seedOldVisits();
    await db.transaction().execute(async (trx) => {
      await trx
        .selectFrom('pageVisits')
        .select('pageId')
        .where('userId', '=', member)
        .where('pageId', '=', ids[0])
        .forUpdate()
        .executeTakeFirstOrThrow();
      await repo.trimPageVisits();
      expect(await stored()).toHaveLength(26);
    });
    await repo.trimPageVisits();
    expect(await stored()).toHaveLength(25);
  });

  it('checks the workspace, trash and inherited restrictions against live pages', async () => {
    const [parent, child, trashed, open] = ids;
    await db
      .updateTable('pages')
      .set({ parentPageId: parent })
      .where('id', '=', child)
      .execute();
    await visit(child);
    await visit(trashed);
    await visit(open);

    await db
      .insertInto('pageAccess')
      .values({ pageId: parent, spaceId, workspaceId, accessLevel: 'restricted' })
      .execute();
    await db
      .updateTable('pages')
      .set({ deletedAt: new Date() })
      .where('id', '=', trashed)
      .execute();
    await db
      .updateTable('pages')
      .set({ title: 'Renamed' })
      .where('id', '=', open)
      .execute();
    await visit(parent);
    await repo.recordPageVisit(member, randomUUID(), ids[4]);
    expect(await stored()).toHaveLength(3);
    expect(await recent()).toMatchObject([{ id: open, title: 'Renamed' }]);
    expect(await repo.getRecentlyViewedPages(member, randomUUID())).toEqual([]);
  });

  it('checks active space membership on both recording and reading', async () => {
    const setArchived = (archivedAt: Date | null) =>
      db.updateTable('spaces').set({ archivedAt }).where('id', '=', spaceId).execute();
    await visit(ids[0]);
    await setArchived(new Date());
    await visit(ids[1]);
    expect(await recent()).toEqual([]);

    await setArchived(null);
    await db.deleteFrom('spaceMembers').where('userId', '=', member).execute();
    await visit(ids[2]);
    expect(await recent()).toEqual([]);
    expect(await stored()).toEqual([{ pageId: ids[0] }]);
  });
});
