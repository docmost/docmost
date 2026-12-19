import { RawBuilder, sql } from 'kysely';

// closing quote of each lexeme at the end of a tsquery joined by <-> or <N>, like all parts of docker-comp
export const TRAILING_LEXEME_ENDS = "'(?=(?: <(?:-|[0-9]+)> '(?:[^']|'')*')*$)";

// web search syntax ("phrase", or, -word); websearch_to_tsquery never raises a syntax error
export function buildSearchTsquery(query: string): RawBuilder<string> | null {
  if (!/[\p{L}\p{N}]/u.test(query)) {
    return null;
  }

  // the last word may still be half typed; the subquery builds the tsquery once, where generic plans would rebuild it per row
  return sql<string>`(SELECT regexp_replace(websearch_to_tsquery('english', f_unaccent(${query}))::text, ${sql.lit(TRAILING_LEXEME_ENDS)}, ${sql.lit("':*")}, 'g')::tsquery)`;
}
