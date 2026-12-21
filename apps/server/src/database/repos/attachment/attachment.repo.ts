import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { ExpressionBuilder, sql } from 'kysely';
import { jsonObjectFrom } from 'kysely/helpers/postgres';
import { DB } from '@docmost/db/types/db';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import { dbOrTx } from '@docmost/db/utils';
import {
  Attachment,
  InsertableAttachment,
  UpdatableAttachment,
} from '@docmost/db/types/entity.types';
import { AttachmentType } from '../../../core/attachment/attachment.constants';
import { PaginationOptions } from '@docmost/db/pagination/pagination-options';
import { executeWithCursorPagination } from '@docmost/db/pagination/cursor-pagination';
import { restrictedAncestorQuery } from '../page/restricted-ancestor-query';
import { pageShareQuery } from '../share/page-share-query';

@Injectable()
export class AttachmentRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  private baseFields: Array<keyof Attachment> = [
    'id',
    'fileName',
    'filePath',
    'fileSize',
    'fileExt',
    'mimeType',
    'type',
    'diagramType',
    'diagramId',
    'diagramVersion',
    'creatorId',
    'pageId',
    'spaceId',
    'aiChatId',
    'templateId',
    'workspaceId',
    'createdAt',
    'updatedAt',
    'deletedAt',
  ];

  async findById(
    attachmentId: string,
    opts?: {
      trx?: KyselyTransaction;
      includeCreator?: boolean;
      includeSpaceSettings?: boolean;
      pageShareId?: string;
    },
  ) {
    const db = dbOrTx(this.db, opts?.trx);

    return db
      .selectFrom('attachments')
      .select(this.baseFields)
      .$if(opts?.includeCreator, (qb) => qb.select(this.withCreator))
      .$if(!!opts?.pageShareId, (qb) =>
        qb
          .where('attachments.deletedAt', 'is', null)
          .where(({ exists, ref }) =>
            exists(
              pageShareQuery(
                db,
                ref('attachments.pageId'),
                ref('attachments.workspaceId'),
              )
                .select('s.id')
                .where('s.id', '=', opts.pageShareId)
                .where('s.spaceId', '=', ref('attachments.spaceId')),
            ),
          )
          .where(({ not, exists, ref }) =>
            not(exists(restrictedAncestorQuery(db, ref('attachments.pageId')))),
          ),
      )
      .$if(opts?.includeSpaceSettings, (qb) =>
        qb.select((eb) =>
          jsonObjectFrom(
            eb
              .selectFrom('spaces')
              .select('spaces.settings')
              .whereRef('spaces.id', '=', 'attachments.spaceId')
              .whereRef('spaces.workspaceId', '=', 'attachments.workspaceId')
              .where('spaces.deletedAt', 'is', null),
          ).as('space'),
        ),
      )
      .where('id', '=', attachmentId)
      .executeTakeFirst();
  }

  async findDiagramPublish(
    publishId: string,
    owner: { workspaceId: string; pageId?: string; templateId?: string },
  ): Promise<Attachment> {
    const query = this.db
      .selectFrom('attachments')
      .select(this.baseFields)
      .where('diagramPublishId', '=', publishId)
      .where('workspaceId', '=', owner.workspaceId)
      .where('deletedAt', 'is', null);
    return (owner.templateId
      ? query.where('templateId', '=', owner.templateId)
      : query.where('pageId', '=', owner.pageId)
    ).executeTakeFirst();
  }

  private diagramRevisions(
    root: string,
    owner: Pick<Attachment, 'workspaceId' | 'pageId' | 'templateId'>,
  ) {
    const query = this.db
      .selectFrom('attachments')
      .where((eb) => eb.or([eb('id', '=', root), eb('diagramId', '=', root)]))
      .where('workspaceId', '=', owner.workspaceId)
      .where('type', '=', AttachmentType.File)
      .where('diagramType', 'is not', null)
      .where('aiChatId', 'is', null)
      .where('deletedAt', 'is', null);
    return owner.templateId
      ? query
          .where('templateId', '=', owner.templateId)
          .where('pageId', 'is', null)
      : query
          .where('pageId', '=', owner.pageId)
          .where('templateId', 'is', null);
  }

  async findSurvivingDiagramRevision(
    attachmentId: string,
    workspaceId: string,
  ) {
    const owner = await this.db
      .selectFrom('diagramVersionCounters')
      .select(['diagramId', 'pageId', 'templateId'])
      .where('diagramId', '=', (eb) =>
        eb.fn.coalesce(
          eb
            .selectFrom('deletedDiagramRevisions')
            .select('diagramId')
            .where('attachmentId', '=', attachmentId),
          eb.val(attachmentId),
        ),
      )
      .executeTakeFirst();
    if (!owner) return;

    return this.diagramRevisions(owner.diagramId, { ...owner, workspaceId })
      .select(this.baseFields)
      .orderBy('diagramVersion', 'asc')
      .limit(1)
      .executeTakeFirst();
  }

  async findDiagramHistory(attachment: Attachment, beforeVersion?: number) {
    return this.diagramRevisions(
      attachment.diagramId ?? attachment.id,
      attachment,
    )
      .select(['id', 'fileName', 'createdAt', 'diagramVersion as version'])
      .select((eb) => this.withCreator(eb))
      .where('diagramType', '=', attachment.diagramType)
      .$if(beforeVersion != null, (qb) =>
        qb.where('diagramVersion', '<', beforeVersion),
      )
      .orderBy('diagramVersion', 'desc')
      .limit(25)
      .execute();
  }

  async findByIdWithContent(
    attachmentId: string,
    opts?: {
      trx?: KyselyTransaction;
    },
  ): Promise<Attachment> {
    const db = dbOrTx(this.db, opts?.trx);

    return db
      .selectFrom('attachments')
      .select([...this.baseFields, 'textContent'])
      .where('id', '=', attachmentId)
      .executeTakeFirst();
  }

  async insertAttachment(
    insertableAttachment: InsertableAttachment,
    trx?: KyselyTransaction,
  ): Promise<Attachment> {
    const db = dbOrTx(this.db, trx);

    return db
      .insertInto('attachments')
      .values(insertableAttachment)
      .returning(this.baseFields)
      .executeTakeFirst();
  }

  async findBySpaceId(
    spaceId: string,
    opts?: {
      trx?: KyselyTransaction;
    },
  ): Promise<Attachment[]> {
    const db = dbOrTx(this.db, opts?.trx);

    return db
      .selectFrom('attachments')
      .select(this.baseFields)
      .where('spaceId', '=', spaceId)
      .execute();
  }

  async findPageAttachments(pageId: string, pagination: PaginationOptions) {
    let query = this.db
      .selectFrom('attachments')
      .select(this.baseFields)
      .select((eb) => this.withCreator(eb))
      .where('pageId', '=', pageId)
      .where('type', '=', AttachmentType.File)
      .where('deletedAt', 'is', null)
      .where((eb) =>
        eb.or([
          eb('diagramType', 'is', null),
          eb.not(
            eb.exists(
              eb
                .selectFrom('attachments as newer')
                .select('newer.id')
                .whereRef('newer.pageId', '=', 'attachments.pageId')
                .where(
                  'newer.diagramId',
                  '=',
                  eb.fn.coalesce('attachments.diagramId', 'attachments.id'),
                )
                .where('newer.deletedAt', 'is', null)
                .whereRef(
                  'newer.diagramVersion',
                  '>',
                  'attachments.diagramVersion',
                ),
            ),
          ),
        ]),
      );

    if (pagination.query) {
      query = query.where(
        sql`f_unaccent(file_name)`,
        'ilike',
        sql`f_unaccent(${'%' + pagination.query + '%'})`,
      );
    }

    return executeWithCursorPagination(query, {
      perPage: pagination.limit,
      cursor: pagination.cursor,
      beforeCursor: pagination.beforeCursor,
      fields: [{ expression: 'id', direction: 'desc' }],
      parseCursor: (cursor) => ({ id: cursor.id }),
    });
  }

  withCreator(eb: ExpressionBuilder<DB, 'attachments'>) {
    return jsonObjectFrom(
      eb
        .selectFrom('users')
        .select(['users.id', 'users.name', 'users.avatarUrl'])
        .whereRef('users.id', '=', 'attachments.creatorId'),
    ).as('creator');
  }

  async findByIds(
    ids: string[],
    opts?: {
      trx?: KyselyTransaction;
    },
  ): Promise<Attachment[]> {
    if (ids.length === 0) return [];
    const db = dbOrTx(this.db, opts?.trx);

    return db
      .selectFrom('attachments')
      .select(this.baseFields)
      .where('id', 'in', ids)
      .execute();
  }

  async findByAiChatId(
    aiChatId: string,
    opts?: {
      trx?: KyselyTransaction;
    },
  ): Promise<Attachment[]> {
    const db = dbOrTx(this.db, opts?.trx);

    return db
      .selectFrom('attachments')
      .select(this.baseFields)
      .where('aiChatId', '=', aiChatId)
      .execute();
  }

  async findByTemplateId(
    templateId: string,
    opts?: {
      trx?: KyselyTransaction;
    },
  ): Promise<Attachment[]> {
    const db = dbOrTx(this.db, opts?.trx);

    return db
      .selectFrom('attachments')
      .select(this.baseFields)
      .where('templateId', '=', templateId)
      .execute();
  }

  async updateAttachmentsByTemplateId(
    updatable: UpdatableAttachment,
    templateId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    await dbOrTx(this.db, trx)
      .updateTable('attachments')
      .set(updatable)
      .where('templateId', '=', templateId)
      .execute();
  }

  updateAttachmentsByPageId(
    updatableAttachment: UpdatableAttachment,
    pageIds: string[],
    trx?: KyselyTransaction,
  ) {
    return dbOrTx(this.db, trx)
      .updateTable('attachments')
      .set(updatableAttachment)
      .where('pageId', 'in', pageIds)
      .returning(this.baseFields)
      .executeTakeFirst();
  }

  async updateAttachment(
    updatableAttachment: UpdatableAttachment,
    attachmentId: string,
  ): Promise<Attachment> {
    return await this.db
      .updateTable('attachments')
      .set(updatableAttachment)
      .where('id', '=', attachmentId)
      .returning(this.baseFields)
      .executeTakeFirst();
  }

  async claimAttachmentsForChat(
    attachmentIds: string[],
    aiChatId: string,
    creatorId: string,
    workspaceId: string,
  ): Promise<void> {
    if (attachmentIds.length === 0) return;

    await this.db
      .updateTable('attachments')
      .set({ aiChatId })
      .where('id', 'in', attachmentIds)
      .where('creatorId', '=', creatorId)
      .where('workspaceId', '=', workspaceId)
      .where('type', '=', AttachmentType.Chat)
      .where('aiChatId', 'is', null)
      .execute();
  }

  async deleteAttachmentById(attachmentId: string): Promise<void> {
    await this.db
      .deleteFrom('attachments')
      .where('id', '=', attachmentId)
      .executeTakeFirst();
  }

  async deleteDiagramRevision(attachmentId: string): Promise<void> {
    await this.db
      .with('removed', (db) =>
        db
          .deleteFrom('attachments')
          .where('id', '=', attachmentId)
          .returning(['id', 'diagramId', 'pageId', 'templateId']),
      )
      .insertInto('deletedDiagramRevisions')
      .columns(['attachmentId', 'diagramId'])
      .expression((eb) =>
        eb
          .selectFrom('removed')
          .innerJoin(
            'diagramVersionCounters as counter',
            'counter.diagramId',
            'removed.diagramId',
          )
          .whereRef('counter.pageId', 'is not distinct from', 'removed.pageId')
          .whereRef(
            'counter.templateId',
            'is not distinct from',
            'removed.templateId',
          )
          .select(['removed.id', 'counter.diagramId'])
          .forKeyShare('counter'),
      )
      .execute();
  }

  async deleteAttachmentByFilePath(attachmentFilePath: string): Promise<void> {
    await this.db
      .deleteFrom('attachments')
      .where('filePath', '=', attachmentFilePath)
      .executeTakeFirst();
  }
}
