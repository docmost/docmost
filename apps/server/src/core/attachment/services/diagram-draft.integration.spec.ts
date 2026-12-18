import type { MultipartFile } from '@fastify/multipart';
import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { text } from 'node:stream/consumers';
import { CamelCasePlugin, Kysely } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import postgres = require('postgres');
import type { DbInterface } from '../../../database/types/db.interface';
import { LocalDriver } from '../../../integrations/storage/drivers/local.driver';
import { StorageService } from '../../../integrations/storage/storage.service';
import { DiagramDraftService } from './diagram-draft.service';

const databaseUrl = process.env.DIAGRAM_TEST_DATABASE_URL;

(databaseUrl ? describe : describe.skip)('diagram draft checkpoints', () => {
  it('preserves the current SVG through conflicting writes and stale or wrong-owner discards', async () => {
    const storagePath = await mkdtemp(join(tmpdir(), 'diagram-draft-'));
    const db = new Kysely<DbInterface>({
      dialect: new PostgresJSDialect({ postgres: postgres(databaseUrl) }),
      plugins: [new CamelCasePlugin()],
    });
    const workspaceId = randomUUID();
    const pageId = randomUUID();
    const draftId = randomUUID();
    const keyFor = (userId: string) =>
      [workspaceId, userId, 'page', pageId, 'drawio', draftId].join('/');
    const key = keyFor(randomUUID());
    const service = new DiagramDraftService(
      db,
      new StorageService(new LocalDriver({ storagePath })),
    );
    const write = (
      svg: string,
      publishId?: string,
      expectedCheckpointId?: string,
    ) =>
      service.write(
        key,
        {
          filename: 'diagram.svg',
          file: Readable.from([Buffer.from(svg)]),
        } as MultipartFile,
        { publishId, expectedCheckpointId },
      );
    try {
      const publishId = randomUUID();
      const first = await write('<svg/>', publishId);
      const second = await write('<svg><path/></svg>', publishId, first);
      expect(second).not.toBe(first);
      await expect(write('<svg/>', randomUUID())).rejects.toThrow(
        ConflictException,
      );
      await expect(write('<svg/>', publishId, first)).rejects.toThrow(
        ConflictException,
      );
      await service.discard(key, first);
      await service.discard(keyFor(randomUUID()), second);
      const active = await service.read(key);
      expect(active.checkpointId).toBe(second);
      expect(await text(active.stream)).toBe('<svg><path/></svg>');
      const rows = await db
        .selectFrom('diagramDrafts')
        .select('id')
        .where('draftKey', '=', key)
        .execute();
      expect(rows).toEqual([{ id: second }]);
      expect(
        await readdir(join(storagePath, workspaceId, 'diagram-drafts')),
      ).toEqual([second]);

      await service.discard(key, second);
      expect(await service.read(key)).toBeNull();
      await expect(write('<svg/>', publishId, second)).rejects.toThrow(
        ConflictException,
      );
      const legacy = await write('<svg/>');
      await service.discard(key, second);
      const recovered = await service.read(key);
      expect(recovered.checkpointId).toBe(legacy);
      expect(recovered.publishId).toBeNull();
      expect(await text(recovered.stream)).toBe('<svg/>');
      await service.discard(key, legacy);
      expect(await service.read(key)).toBeNull();
    } finally {
      try {
        await db
          .deleteFrom('diagramDrafts')
          .where('draftKey', '=', key)
          .execute();
      } finally {
        await Promise.all([
          db.destroy(),
          rm(storagePath, { recursive: true, force: true }),
        ]);
      }
    }
  });
});
