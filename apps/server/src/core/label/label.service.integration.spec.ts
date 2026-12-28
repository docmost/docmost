import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import * as postgres from 'postgres';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { LabelRepo } from '@docmost/db/repos/label/label.repo';
import { PagePermissionRepo } from '@docmost/db/repos/page/page-permission.repo';
import { SpaceMemberRepo } from '@docmost/db/repos/space/space-member.repo';
import type { DbInterface } from '@docmost/db/types/db.interface';
import type { Page, User, Workspace } from '@docmost/db/types/entity.types';
import { EventName } from '../../common/events/event.contants';
import { LabelController } from './label.controller';
import { LabelService } from './label.service';

const databaseUrl = process.env.TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)('page labels in PostgreSQL', () => {
  const pagination = Object.assign(new PaginationOptions(), { limit: 20 });
  const events = { emit: jest.fn() };
  const ws = { emitPageEvent: jest.fn() };
  let db: Kysely<DbInterface>;
  let service: LabelService;
  let controller: LabelController;
  let workspaceId: string;
  let userId: string;
  let spaceId: string;

  beforeAll(() => {
    db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({ postgres: postgres(databaseUrl) }),
      plugins: [new CamelCasePlugin()],
    });
    const labels = new LabelRepo(
      db,
      new SpaceMemberRepo(db, null, null, null),
      new PagePermissionRepo(db, null, null),
    );
    service = new LabelService(labels, events as any, ws as any, db);
    controller = new LabelController(service, labels, null);
  });

  afterAll(() => db.destroy());

  beforeEach(async () => {
    workspaceId = randomUUID();
    await db.insertInto('workspaces').values({ id: workspaceId }).execute();
    ({ id: userId } = await db
      .insertInto('users')
      .values({ workspaceId, email: `${workspaceId}@example.test` })
      .returning('id')
      .executeTakeFirstOrThrow());
    ({ id: spaceId } = await db
      .insertInto('spaces')
      .values({ workspaceId, slug: randomUUID() })
      .returning('id')
      .executeTakeFirstOrThrow());
    await db
      .insertInto('spaceMembers')
      .values({ spaceId, userId, role: 'reader' })
      .execute();
  });

  afterEach(async () => {
    await db.deleteFrom('workspaces').where('id', '=', workspaceId).execute();
    jest.clearAllMocks();
  });

  const createPage = (
    values: { isBase?: boolean; parentPageId?: string } = {},
  ): Promise<Page> =>
    db
      .insertInto('pages')
      .values({ workspaceId, spaceId, slugId: randomUUID(), ...values })
      .returningAll()
      .executeTakeFirstOrThrow() as Promise<Page>;

  const restrictPage = ({ id: pageId }: Page) =>
    db
      .insertInto('pageAccess')
      .values({ pageId, workspaceId, spaceId, accessLevel: 'restricted' })
      .returning('id')
      .executeTakeFirstOrThrow();

  const labelsOn = async (page: Page) =>
    (await service.getPageLabels(page.id, pagination)).items.map((l) => l.name);

  const labelsInUse = async () =>
    (await service.getLabels(workspaceId, userId, 'page', pagination)).items.map(
      (l) => l.name,
    );

  it('removes several labels by name in one change', async () => {
    const page = await createPage();
    const other = await createPage();
    await service.addLabelsToPage(page, ['meeting-notes', 'draft', 'runbook']);
    await service.addLabelsToPage(other, ['draft']);
    jest.clearAllMocks();

    await service.removeLabelsFromPage(page, [
      'Meeting Notes',
      'draft',
      'unknown',
    ]);

    expect(await labelsOn(page)).toEqual(['runbook']);
    expect(await labelsOn(other)).toEqual(['draft']);
    expect(await labelsInUse()).toEqual(['draft', 'runbook']);
    expect(events.emit).toHaveBeenCalledTimes(1);
    expect(events.emit).toHaveBeenCalledWith(EventName.PAGE_UPDATED, {
      pageIds: [page.id],
      workspaceId,
    });
    expect(ws.emitPageEvent).toHaveBeenCalledTimes(1);
  });

  it('drops a label once its last page removes it', async () => {
    const page = await createPage();
    const other = await createPage();
    const [draft] = await service.addLabelsToPage(page, ['draft']);
    await service.addLabelsToPage(other, ['draft']);
    const stored = () =>
      db.selectFrom('labels').select('name').where('id', '=', draft.id).execute();

    await service.removeLabelFromPage(page, draft.id);
    expect(await labelsOn(page)).toEqual([]);
    expect(await stored()).toEqual([{ name: 'draft' }]);

    await service.removeLabelsFromPage(other, ['draft']);
    expect(await stored()).toEqual([]);
  });

  it('refuses to remove a label that does not exist by id', async () => {
    const page = await createPage();
    await expect(
      service.removeLabelFromPage(page, randomUUID()),
    ).rejects.toThrow('Label not found');
  });

  it('labels two pages at the same time', async () => {
    for (let round = 0; round < 10; round++) {
      const page = await createPage();
      const other = await createPage();

      await Promise.all([
        service.addLabelsToPage(page, ['guide', 'hr']),
        service.addLabelsToPage(other, ['hr', 'guide']),
      ]);

      expect(await labelsOn(page)).toHaveLength(2);
      expect(await labelsOn(other)).toHaveLength(2);
    }
  });

  it('keeps a label that moves to another page at the same time', async () => {
    const names = ['a-b', 'aa', 'current'];
    for (let round = 0; round < 30; round++) {
      const from = await createPage();
      const to = await createPage();
      await service.addLabelsToPage(from, names);

      await Promise.all([
        service.removeLabelsFromPage(from, names),
        service.addLabelsToPage(to, names),
      ]);

      expect(await labelsOn(to)).toEqual(names);
      await service.removeLabelsFromPage(to, names);
    }
  });

  it('lists only the labels of pages the user can open', async () => {
    const open = await createPage();
    const restricted = await createPage();
    const subpage = await createPage({ parentPageId: restricted.id });
    await service.addLabelsToPage(open, ['guide', 'shared']);
    await service.addLabelsToPage(restricted, ['payroll', 'shared']);
    await service.addLabelsToPage(subpage, ['salaries']);
    const { id: pageAccessId } = await restrictPage(restricted);

    expect(await labelsInUse()).toEqual(['guide', 'shared']);

    await db
      .insertInto('pagePermissions')
      .values({ pageAccessId, userId, role: 'reader' })
      .execute();

    expect(await labelsInUse()).toEqual([
      'guide',
      'payroll',
      'salaries',
      'shared',
    ]);
  });

  it('answers alike for a label the user cannot see and an unknown one', async () => {
    const page = await createPage();
    await service.addLabelsToPage(page, ['payroll']);
    await restrictPage(page);

    for (const name of ['payroll', 'unknown']) {
      await expect(
        controller.findPagesByLabel(
          { name },
          Object.assign(new PaginationOptions(), { cursor: 'broken' }),
          { id: userId } as User,
          { id: workspaceId } as Workspace,
        ),
      ).rejects.toThrow('Invalid cursor');
    }
  });

  it('marks the bases among the pages with a label', async () => {
    const page = await createPage();
    const base = await createPage({ isBase: true });
    const [label] = await service.addLabelsToPage(page, ['roadmap']);
    await service.addLabelsToPage(base, ['roadmap']);

    const { items } = await service.findPagesByLabel(label.id, userId, {
      pagination,
    });

    expect(new Map(items.map((item) => [item.id, item.isBase]))).toEqual(
      new Map([
        [page.id, false],
        [base.id, true],
      ]),
    );
  });
});
