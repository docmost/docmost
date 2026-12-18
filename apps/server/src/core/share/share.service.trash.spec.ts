import {
  CamelCasePlugin,
  CompiledQuery,
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { ShareService } from './share.service';

describe('ShareService trashed spaces', () => {
  it('refuses sharing for a trashed space', async () => {
    const queries: CompiledQuery[] = [];
    const db = new Kysely<any>({
      dialect: {
        createAdapter: () => new PostgresAdapter(),
        createDriver: () => new DummyDriver(),
        createIntrospector: (kysely) => new PostgresIntrospector(kysely),
        createQueryCompiler: () => new PostgresQueryCompiler(),
      },
      plugins: [new CamelCasePlugin()],
      log: (event) => {
        if (event.level === 'query') queries.push(event.query);
      },
    });
    const service = new ShareService(
      {} as any,
      {} as any,
      {} as any,
      db as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );

    await expect(service.isSharingAllowed('ws-1', 'space-1')).resolves.toBe(
      false,
    );
    expect(queries[queries.length - 1].sql).toContain(
      '"spaces"."deleted_at" is null',
    );
  });
});
