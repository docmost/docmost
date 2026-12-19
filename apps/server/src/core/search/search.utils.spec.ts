import {
  DummyDriver,
  Kysely,
  PostgresAdapter,
  PostgresIntrospector,
  PostgresQueryCompiler,
} from 'kysely';
import { buildSearchTsquery, TRAILING_LEXEME_ENDS } from './search.utils';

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
  it('builds the tsquery once from the whole query as web search syntax', () => {
    const compiled = compile('"release notes" or draft -old');

    expect(compiled.sql).toBe(
      "(SELECT regexp_replace(websearch_to_tsquery('english', f_unaccent($1))::text, " +
        "'''(?=(?: <(?:-|[0-9]+)> ''(?:[^'']|'''')*'')*$)', ''':*', 'g')::tsquery)",
    );
    expect(compiled.parameters).toEqual(['"release notes" or draft -old']);
  });

  it.each(['', '   ', '!!!', "& | ! : ' ( ) * < >", '"" -', '́', '⃝ ̀'])(
    'returns null for %j, which has no letters or digits',
    (query) => {
      expect(buildSearchTsquery(query)).toBeNull();
    },
  );
});

describe('TRAILING_LEXEME_ENDS', () => {
  const prefixTrailing = (tsquery: string) =>
    tsquery.replace(new RegExp(TRAILING_LEXEME_ENDS, 'g'), "':*");

  it.each([
    ["'rele'", "'rele':*"],
    ["'releas' & 'note'", "'releas' & 'note':*"],
    ["'black' | 'rebas'", "'black' | 'rebas':*"],
    ["'releas' & !'draft'", "'releas' & !'draft':*"],
    [
      "'docker-comp' <-> 'docker' <-> 'comp'",
      "'docker-comp':* <-> 'docker':* <-> 'comp':*",
    ],
    ["'releas' & 'theme' <-> 'set'", "'releas' & 'theme':* <-> 'set':*"],
    ["'state' <3> 'art'", "'state':* <3> 'art':*"],
    ["'o''' <-> 'reilli'", "'o''':* <-> 'reilli':*"],
    ["!( 'rm' <-> 'rf' )", "!( 'rm' <-> 'rf' )"],
    ['', ''],
  ])('turns %j into %j', (tsquery, prefixed) => {
    expect(prefixTrailing(tsquery)).toBe(prefixed);
  });
});
