import { RawBuilder, sql } from 'kysely';

// each word becomes a quoted operand, so typed text never reaches tsquery syntax
export function buildSearchTsquery(query: string): RawBuilder<string> | null {
  // unaccent can empty a word without letters or digits, and '' is a tsquery syntax error
  const words = query
    .split(/\s+/u)
    .filter((word) => /[\p{L}\p{N}]/u.test(word));

  if (words.length === 0) {
    return null;
  }

  const operands = words.map((word, index) => {
    // the last word may still be half typed
    const prefix = index === words.length - 1 ? sql` || ':*'` : sql``;
    // quote after unaccent, which can output quotes; a backslash (chr(92)) makes quote_literal write E'...'
    return sql`to_tsquery('english', quote_literal(replace(f_unaccent(${word}), chr(92), ' '))${prefix})`;
  });

  return sql<string>`(${sql.join(operands, sql` && `)})`;
}
