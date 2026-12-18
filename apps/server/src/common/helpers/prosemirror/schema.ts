import { Extensions, getSchema } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';

// Page, template and export extensions have distinct schemas.
const schemas = new WeakMap<Extensions, Schema>();

export function getDocumentSchema(extensions: Extensions): Schema {
  let schema = schemas.get(extensions);
  if (!schema) {
    schema = getSchema(extensions);
    schemas.set(extensions, schema);
  }
  return schema;
}
