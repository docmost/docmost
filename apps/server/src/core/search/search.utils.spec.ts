import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { buildSearchTsquery } from './search.utils';

const db = new Kysely<any>({
  dialect: {
    createAdapter: () => new PostgresAdapter(),
    createDriver: () => new DummyDriver(),
    createIntrospector: (kysely) => new PostgresIntrospector(kysely),
    createQueryCompiler: () => new PostgresQueryCompiler(),
  },
});

function compile(query: string) {
  return buildSearchTsquery(query).compile(db);
}

describe('buildSearchTsquery', () => {
  it('quotes each unaccented word as its own operand and prefixes the last', () => {
    const compiled = compile('node.js guide');

    expect(compiled.sql).toBe(
      "(to_tsquery('english', quote_literal(replace(f_unaccent($1), chr(92), ' '))) && " +
        "to_tsquery('english', quote_literal(replace(f_unaccent($2), chr(92), ' ')) || ':*'))",
    );
    expect(compiled.parameters).toEqual(['node.js', 'guide']);
  });

  it.each([
    ['welcome', ['welcome']],
    ['ʻohana', ['ʻohana']],
    ['⑴', ['⑴']],
    ["a & | ! : ' (", ['a']],
    ['help@example.com', ['help@example.com']],
    ['café  naïve\tuser', ['café', 'naïve', 'user']],
    ['óhana ́', ['óhana']],
  ])('splits %j into the words %j', (query, words) => {
    expect(compile(query).parameters).toEqual(words);
  });

  it.each(['', '   ', '!!!', "& | ! : ' ( ) * < >", '́', '⃝ ̀'])(
    'returns null for %j, which has no words',
    (query) => {
      expect(buildSearchTsquery(query)).toBeNull();
    },
  );
});
