import { randomUUID } from 'node:crypto';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import { AttachmentService } from '../../../core/attachment/services/attachment.service';
import { StorageOption } from '../../../integrations/storage/interfaces';
import type { StorageService } from '../../../integrations/storage/storage.service';
import type { DbInterface } from '../../types/db.interface';
import { AttachmentRepo } from './attachment.repo';

const databaseUrl = process.env.DIAGRAM_TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)(
  'diagram history in PostgreSQL',
  () => {
    it.each(['page', 'template'] as const)(
      'finds surviving %s revisions through deleted IDs and preserves their version numbers',
      async (owner) => {
        const db = new Kysely<DbInterface>({
          dialect: new PostgresJSDialect({
            postgres: postgres(databaseUrl, { max: 1 }),
          }),
          plugins: [new CamelCasePlugin()],
        });
        const trx = await db.startTransaction().execute();
        try {
          const { id: workspaceId } = await trx
            .insertInto('workspaces')
            .defaultValues()
            .returning('id')
            .executeTakeFirstOrThrow();
          const { id: creatorId } = await trx
            .insertInto('users')
            .values({ workspaceId, email: `${randomUUID()}@example.test` })
            .returning('id')
            .executeTakeFirstOrThrow();
          const { id: spaceId } = await trx
            .insertInto('spaces')
            .values({ workspaceId, slug: randomUUID() })
            .returning('id')
            .executeTakeFirstOrThrow();
          const page = await trx
            .insertInto('pages')
            .values({ workspaceId, spaceId, slugId: randomUUID() })
            .returning('id')
            .executeTakeFirstOrThrow();
          const template = await trx
            .insertInto('templates')
            .values({ workspaceId })
            .returning('id')
            .executeTakeFirstOrThrow();
          const target =
            owner === 'page'
              ? { pageId: page.id }
              : { templateId: template.id };
          const repo = new AttachmentRepo(trx);
          const storage = {
            delete: jest.fn(),
            exists: jest.fn(),
            getDriverName: jest.fn().mockReturnValue(StorageOption.AZURE),
          };
          const service = new AttachmentService(
            storage as unknown as StorageService,
            repo,
            null,
            null,
            null,
            trx,
            null,
            null,
          );
          const save = (diagramId?: string) =>
            repo.insertAttachment({
              workspaceId,
              creatorId,
              spaceId,
              ...target,
              diagramId,
              diagramType: 'drawio',
              type: 'file',
              fileExt: '.svg',
              fileName: 'Test.drawio.svg',
              filePath: randomUUID(),
            });

          const first = await save();
          const second = await save(first.id);
          const third = await save(first.id);
          const resolve = (id: string) =>
            repo.findSurvivingDiagramRevision(id, workspaceId);
          const deleted = () =>
            trx
              .selectFrom('deletedDiagramRevisions')
              .selectAll()
              .where('diagramId', '=', first.id)
              .execute();
          const storageError = new Error('File deletion failed');
          for (const driver of [StorageOption.LOCAL, StorageOption.S3]) {
            storage.getDriverName.mockReturnValueOnce(driver);
            storage.delete.mockRejectedValueOnce(storageError);
            await expect(service.deleteAttachment(third)).rejects.toBe(
              storageError,
            );
          }
          expect(storage.exists).not.toHaveBeenCalled();
          storage.delete.mockRejectedValueOnce(storageError);
          storage.exists.mockResolvedValueOnce(true);
          await expect(service.deleteAttachment(third)).rejects.toBe(
            storageError,
          );
          storage.delete.mockRejectedValueOnce(storageError);
          storage.exists.mockRejectedValueOnce(
            new Error('File status unavailable'),
          );
          await expect(service.deleteAttachment(third)).rejects.toBe(
            storageError,
          );
          expect(await repo.findById(third.id)).toBeDefined();
          storage.delete.mockRejectedValueOnce(new Error('File already gone'));
          storage.exists.mockResolvedValueOnce(false);
          await service.deleteAttachment(third);
          expect(storage.delete).toHaveBeenCalledWith(third.filePath);
          expect(await repo.findById(third.id)).toBeUndefined();
          expect(await resolve(third.id)).toMatchObject({ id: first.id });
          expect(
            await repo.findSurvivingDiagramRevision(third.id, randomUUID()),
          ).toBeUndefined();
          expect(await deleted()).toEqual([
            { attachmentId: third.id, diagramId: first.id },
          ]);

          await service.deleteAttachment(first);
          expect(await resolve(first.id)).toMatchObject({ id: second.id });
          expect(await resolve(third.id)).toMatchObject({ id: second.id });
          expect(await deleted()).toHaveLength(1);

          const history = await repo.findDiagramHistory(second);
          expect(history.map(({ id, version }) => [id, version])).toEqual([
            [second.id, 2],
          ]);
          const fourth = await save(second.diagramId);
          expect(fourth.diagramVersion).toBe(4);
          expect(
            (await repo.findDiagramHistory(second, fourth.diagramVersion)).map(
              (r) => r.version,
            ),
          ).toEqual([2]);
          expect(
            await repo.findDiagramHistory(second, second.diagramVersion),
          ).toEqual([]);

          const fifth = await save(second.diagramId);
          const [cursor] = await repo.findDiagramHistory(second);
          await service.deleteAttachment(fifth);
          expect(
            (await repo.findDiagramHistory(second, cursor.version)).map(
              (r) => r.version,
            ),
          ).toEqual([4, 2]);

          expect(
            (await repo.findDiagramHistory(await resolve(third.id))).map(
              (r) => r.version,
            ),
          ).toEqual([4, 2]);
          await service.deleteAttachment(second);
          expect(await resolve(third.id)).toMatchObject({ id: fourth.id });
          await service.deleteAttachment(fourth);
          expect(await resolve(first.id)).toBeUndefined();
          expect(await resolve(third.id)).toBeUndefined();

          const ownerTable = owner === 'page' ? 'pages' : 'templates';
          await trx
            .deleteFrom(ownerTable)
            .where('id', '=', owner === 'page' ? page.id : template.id)
            .execute();
          expect(await deleted()).toEqual([]);
        } finally {
          await trx.rollback().execute();
          await db.destroy();
        }
      },
    );
  },
);
