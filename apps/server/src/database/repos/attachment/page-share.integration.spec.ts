import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import * as postgres from 'postgres';
import { ShareService } from '../../../core/share/share.service';
import type { DbInterface } from '../../types/db.interface';
import { AttachmentRepo } from './attachment.repo';
import { PageRepo } from '../page/page.repo';
import { ShareRepo } from '../share/share.repo';

const databaseUrl = process.env.SHARE_TEST_DATABASE_URL;

(databaseUrl ? it : it.skip)(
  'checks direct and inherited shares in the attachment query',
  async () => {
    let queries = 0;
    const db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({
        postgres: postgres(databaseUrl, { max: 1 }),
      }),
      plugins: [new CamelCasePlugin()],
      log: (event) => {
        if (event.level === 'query') queries++;
      },
    });
    const trx = await db.startTransaction().execute();
    try {
      const workspaceId = randomUUID();
      const creatorId = randomUUID();
      const spaceId = randomUUID();
      const root = randomUUID();
      const parent = randomUUID();
      const pageId = randomUUID();
      const scope = { workspaceId, spaceId };
      await trx.insertInto('workspaces').values({ id: workspaceId }).execute();
      await trx
        .insertInto('users')
        .values({
          id: creatorId,
          workspaceId,
          email: `${creatorId}@example.test`,
        })
        .execute();
      await trx
        .insertInto('spaces')
        .values({
          id: spaceId,
          workspaceId,
          slug: randomUUID(),
        })
        .execute();
      await trx
        .insertInto('pages')
        .values([
          { ...scope, id: root, slugId: randomUUID(), parentPageId: null },
          { ...scope, id: parent, slugId: randomUUID(), parentPageId: root },
          { ...scope, id: pageId, slugId: randomUUID(), parentPageId: parent },
        ])
        .execute();
      const shares = new ShareRepo(trx, null, null);
      const service = new ShareService(
        shares,
        null,
        null,
        trx,
        null,
        null,
        null,
        null,
      );
      const attachments = new AttachmentRepo(trx);
      const pages = new PageRepo(trx, null, null, null);
      const file = await attachments.insertAttachment({
        ...scope,
        pageId,
        creatorId,
        fileName: 'a.png',
        fileExt: '.png',
        filePath: randomUUID(),
        type: 'file',
      });
      const issue = (id: string, includeSubPages = false) =>
        shares.insertShare({
          ...scope,
          pageId: id,
          key: randomUUID(),
          includeSubPages,
        });
      const canRead = async (pageShareId: string) => {
        const before = queries;
        const result = await attachments.findById(file.id, { pageShareId });
        expect(queries - before).toBe(1);
        return result?.id === file.id;
      };

      const direct = await issue(pageId);
      expect(await canRead(direct.id)).toBe(true);
      await shares.deleteShare(direct.id);
      expect(await canRead(direct.id)).toBe(false);

      const inherited = await issue(root, true);
      expect(await canRead(direct.id)).toBe(false);
      expect(await canRead(inherited.id)).toBe(true);

      // A closer share that excludes subpages does not hide the page from the root's share.
      const closer = await issue(parent);
      const listed = await pages.getPageAndDescendantsExcludingRestricted(
        root,
        { includeContent: false },
      );
      expect(listed.map((page) => page.id)).toContain(pageId);
      for (const includeSubPages of [false, null]) {
        await shares.updateShare({ includeSubPages }, closer.id);
        expect(
          await service.getShareForPage(pageId, workspaceId),
        ).toMatchObject({
          id: inherited.id,
          level: 2,
        });
        expect(await canRead(inherited.id)).toBe(true);
        expect(await canRead(closer.id)).toBe(false);
      }
      await shares.deleteShare(closer.id);
      await shares.updateShare({ includeSubPages: false }, inherited.id);
      expect(await canRead(inherited.id)).toBe(false);
      await shares.updateShare({ includeSubPages: true }, inherited.id);
      expect(await canRead(inherited.id)).toBe(true);

      // The nearest parent has conflicting shares and the root allows subpages.
      for (const firstAllows of [true, false]) {
        const first = await issue(parent, firstAllows);
        const second = await issue(parent, !firstAllows);
        const allowed = firstAllows ? first : second;
        const denied = firstAllows ? second : first;

        expect(
          await service.getShareForPage(pageId, workspaceId),
        ).toMatchObject({
          id: allowed.id,
          level: 1,
        });
        expect(
          await service.getShareForPage(parent, workspaceId),
        ).toMatchObject({
          id: allowed.id,
          level: 0,
          includeSubPages: true,
        });
        expect(await canRead(allowed.id)).toBe(true);
        expect(await canRead(denied.id)).toBe(false);
        expect(await canRead(inherited.id)).toBe(false);

        await shares.updateShare({ includeSubPages: null }, denied.id);
        expect(await canRead(allowed.id)).toBe(true);
        expect(await canRead(denied.id)).toBe(false);
        await shares.updateShare({ includeSubPages: true }, denied.id);
        expect(await canRead(allowed.id)).toBe(true);
        expect(await canRead(denied.id)).toBe(true);

        await shares.deleteShare(denied.id);
        expect(
          await service.getShareForPage(pageId, workspaceId),
        ).toMatchObject({
          id: allowed.id,
          level: 1,
        });
        expect(await canRead(allowed.id)).toBe(true);
        await shares.deleteShare(allowed.id);
      }

      await trx
        .updateTable('pages')
        .set({ parentPageId: null })
        .where('id', '=', pageId)
        .execute();
      expect(await canRead(inherited.id)).toBe(false);
      await trx
        .updateTable('pages')
        .set({ parentPageId: parent })
        .where('id', '=', pageId)
        .execute();
      await shares.deleteShare(inherited.id);
      expect(await canRead(inherited.id)).toBe(false);

      const replacement = await issue(pageId);
      expect(await canRead(direct.id)).toBe(false);
      expect(await canRead(replacement.id)).toBe(true);
      await trx
        .insertInto('pageAccess')
        .values({
          ...scope,
          pageId: root,
          accessLevel: 'restricted',
        })
        .execute();
      expect(await canRead(replacement.id)).toBe(false);
    } finally {
      await trx.rollback().execute();
      await db.destroy();
    }
  },
);
