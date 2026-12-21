import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import * as postgres from 'postgres';
import type { DbInterface } from '../../types/db.interface';
import { AttachmentRepo } from './attachment.repo';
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
      const shares = new ShareRepo(trx, null);
      const attachments = new AttachmentRepo(trx);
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
      const closer = await issue(parent);
      expect(await canRead(inherited.id)).toBe(false);
      await shares.deleteShare(closer.id);
      await shares.updateShare({ includeSubPages: false }, inherited.id);
      expect(await canRead(inherited.id)).toBe(false);
      await shares.updateShare({ includeSubPages: true }, inherited.id);
      expect(await canRead(inherited.id)).toBe(true);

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
