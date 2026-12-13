import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB, KyselyTransaction } from '@docmost/db/types/kysely.types';
import {
  Integration,
  InsertableIntegration,
  UpdatableIntegration,
} from '@docmost/db/types/entity.types';
import { dbOrTx } from '@docmost/db/utils';
import { IntegrationRegistry } from '../registry/integration-registry';

@Injectable()
export class IntegrationRepo {
  constructor(
    @InjectKysely() private readonly db: KyselyDB,
    private readonly registry: IntegrationRegistry,
  ) {}

  private installed(trx?: KyselyTransaction) {
    const { disabledTypes } = this.registry;
    return dbOrTx(this.db, trx)
      .selectFrom('integrations')
      .selectAll()
      .where('deletedAt', 'is', null)
      .$if(disabledTypes.length > 0, (query) =>
        query.where('type', 'not in', disabledTypes),
      );
  }

  async findById(
    integrationId: string,
    trx?: KyselyTransaction,
  ): Promise<Integration | undefined> {
    return this.installed(trx)
      .where('id', '=', integrationId)
      .executeTakeFirst();
  }

  async findByWorkspaceAndType(
    workspaceId: string,
    type: string,
    trx?: KyselyTransaction,
  ): Promise<Integration | undefined> {
    return this.installed(trx)
      .where('workspaceId', '=', workspaceId)
      .where('type', '=', type)
      .executeTakeFirst();
  }

  async findAllByWorkspace(
    workspaceId: string,
    trx?: KyselyTransaction,
  ): Promise<Integration[]> {
    return this.installed(trx)
      .where('workspaceId', '=', workspaceId)
      .execute();
  }

  async insertOrRestore(
    integration: InsertableIntegration,
    trx?: KyselyTransaction,
  ): Promise<Integration> {
    const db = dbOrTx(this.db, trx);
    return db
      .insertInto('integrations')
      .values(integration)
      .onConflict((oc) =>
        oc.columns(['type', 'workspaceId']).doUpdateSet({
          deletedAt: null,
          installedById: integration.installedById,
          // Stale settings could re-claim a tenant (slackTeamId) another workspace now holds.
          settings: null,
          updatedAt: new Date(),
        }),
      )
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async update(
    integrationId: string,
    data: UpdatableIntegration,
    trx?: KyselyTransaction,
  ): Promise<Integration> {
    const db = dbOrTx(this.db, trx);
    return db
      .updateTable('integrations')
      .set({ ...data, updatedAt: new Date() })
      .where('id', '=', integrationId)
      .returningAll()
      .executeTakeFirstOrThrow();
  }

  async softDelete(
    integrationId: string,
    trx?: KyselyTransaction,
  ): Promise<void> {
    const db = dbOrTx(this.db, trx);
    await db
      .updateTable('integrations')
      .set({ deletedAt: new Date() })
      .where('id', '=', integrationId)
      .execute();
  }

  async findByTypeAndSettingsField(
    type: string,
    key: string,
    value: string,
    trx?: KyselyTransaction,
  ): Promise<Integration | undefined> {
    return this.installed(trx)
      .where('type', '=', type)
      .where(sql<string>`settings->>${sql.lit(key)}`, '=', value)
      .executeTakeFirst();
  }
}
