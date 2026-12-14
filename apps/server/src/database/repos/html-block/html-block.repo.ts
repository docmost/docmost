import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { dbOrTx, executeTx } from '@docmost/db/utils';
import { HtmlBlock, InsertableHtmlBlock } from '@docmost/db/types/entity.types';

const MAX_BATCH_ROWS = 1000;
const MAX_BATCH_BYTES = 8 * 1024 * 1024;
const savedFields = [
  'id',
  'pageId',
  'templateId',
  'revision',
  'createdAt',
] as const;

@Injectable()
export class HtmlBlockRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async insert(data: InsertableHtmlBlock, trx?: KyselyTransaction) {
    return dbOrTx(this.db, trx)
      .insertInto('htmlBlocks')
      .values(data)
      .returning(savedFields)
      .executeTakeFirstOrThrow();
  }

  async updateContent(
    block: Pick<
      HtmlBlock,
      'id' | 'workspaceId' | 'pageId' | 'templateId' | 'revision' | 'content'
    >,
    trx: KyselyTransaction,
  ) {
    return trx
      .updateTable('htmlBlocks')
      .set({ content: block.content, revision: block.revision + 1 })
      .where('workspaceId', '=', block.workspaceId)
      .where('id', '=', block.id)
      .where('revision', '=', block.revision)
      .where(
        block.pageId ? 'pageId' : 'templateId',
        '=',
        block.pageId ?? block.templateId,
      )
      .returning(savedFields)
      .executeTakeFirst();
  }

  async insertMany(
    rows: InsertableHtmlBlock[],
    trx?: KyselyTransaction,
  ): Promise<void> {
    if (!rows.length) return;
    await executeTx(
      this.db,
      async (tx) => {
        let start = 0;
        while (start < rows.length) {
          let end = start;
          let bytes = 0;
          while (end < rows.length && end - start < MAX_BATCH_ROWS) {
            bytes += Buffer.byteLength(rows[end].content);
            if (end > start && bytes > MAX_BATCH_BYTES) break;
            end++;
          }
          await tx
            .insertInto('htmlBlocks')
            .values(rows.slice(start, end))
            .execute();
          start = end;
        }
      },
      trx,
    );
  }

  async findById(
    id: string,
    workspaceId: string,
    trx?: KyselyTransaction,
  ): Promise<HtmlBlock | undefined> {
    return dbOrTx(this.db, trx)
      .selectFrom('htmlBlocks')
      .selectAll()
      .where('workspaceId', '=', workspaceId)
      .where('id', '=', id)
      .executeTakeFirst();
  }

  async findByIds(
    ids: string[],
    workspaceId: string,
    trx?: KyselyTransaction,
  ): Promise<HtmlBlock[]> {
    if (ids.length === 0) return [];
    return dbOrTx(this.db, trx)
      .selectFrom('htmlBlocks')
      .selectAll()
      .where('workspaceId', '=', workspaceId)
      .where('id', 'in', ids)
      .execute();
  }
}
