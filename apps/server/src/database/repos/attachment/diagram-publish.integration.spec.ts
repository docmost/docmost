import type { MultipartFile } from '@fastify/multipart';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import { AttachmentService } from '../../../core/attachment/services/attachment.service';
import { LocalDriver } from '../../../integrations/storage/drivers/local.driver';
import { StorageService } from '../../../integrations/storage/storage.service';
import type { DbInterface } from '../../types/db.interface';
import { AttachmentRepo } from './attachment.repo';

const databaseUrl = process.env.DIAGRAM_TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)(
  'diagram publishing in PostgreSQL',
  () => {
    it('keeps one file and revision when concurrent updates and a later retry share a publish ID', async () => {
      const storagePath = await mkdtemp(join(tmpdir(), 'diagram-publish-'));
      const db = new Kysely<DbInterface>({
        dialect: new PostgresJSDialect({ postgres: postgres(databaseUrl) }),
        plugins: [new CamelCasePlugin()],
      });
      const workspaceId = randomUUID();
      try {
        await db.insertInto('workspaces').values({ id: workspaceId }).execute();
        const { id: userId } = await db
          .insertInto('users')
          .values({ workspaceId, email: 'editor@example.test' })
          .returning('id')
          .executeTakeFirstOrThrow();
        const { id: templateId } = await db
          .insertInto('templates')
          .values({ workspaceId })
          .returning('id')
          .executeTakeFirstOrThrow();
        const storage = new StorageService(new LocalDriver({ storagePath }));
        const upload = jest.spyOn(storage, 'upload');
        const repo = new AttachmentRepo(db);
        const service = new AttachmentService(
          storage,
          repo,
          null,
          null,
          null,
          db,
          null,
          null,
        );
        const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
        const publish = (
          publishId: string,
          previousAttachmentId?: string,
          file = Readable.from([svg]),
        ) =>
          service.uploadFile({
            filePromise: Promise.resolve({
              filename: 'Test.drawio.svg',
              file,
            } as MultipartFile),
            diagramType: 'drawio',
            workspaceId,
            userId,
            templateId,
            spaceId: null,
            previousAttachmentId,
            publishId,
          });

        const { attachment: root } = await publish(randomUUID());
        const publishId = randomUUID();
        let readers = 0;
        let start: () => void;
        const bothReading = new Promise<void>((resolve) => {
          start = resolve;
        });
        // Both requests pass the initial lookup before either can finish its file.
        async function* overlappingUpload() {
          if (++readers === 2) start();
          await bothReading;
          yield svg;
        }
        const updates = await Promise.all([
          publish(publishId, root.id, Readable.from(overlappingUpload())),
          publish(publishId, root.id, Readable.from(overlappingUpload())),
        ]);
        expect(updates.filter((update) => update.created)).toHaveLength(1);
        const revision = updates[0].attachment;
        expect(updates[1].attachment.id).toBe(revision.id);
        expect(await storage.read(revision.filePath)).toEqual(svg);

        upload.mockClear();
        const retry = await publish(publishId, root.id);
        expect(retry).toMatchObject({
          attachment: { id: revision.id },
          created: false,
        });
        expect(upload).not.toHaveBeenCalled();

        const { attachment: next } = await publish(randomUUID(), root.id);
        const history = await repo.findDiagramHistory(next);
        expect(history.map(({ id, version }) => [id, version])).toEqual([
          [next.id, 3],
          [revision.id, 2],
          [root.id, 1],
        ]);
        const files = await readdir(storagePath, {
          withFileTypes: true,
          recursive: true,
        });
        expect(files.filter((file) => file.isFile())).toHaveLength(3);
      } finally {
        try {
          await db
            .deleteFrom('workspaces')
            .where('id', '=', workspaceId)
            .execute();
        } finally {
          await Promise.all([
            db.destroy(),
            rm(storagePath, { recursive: true, force: true }),
          ]);
        }
      }
    });
  },
);
