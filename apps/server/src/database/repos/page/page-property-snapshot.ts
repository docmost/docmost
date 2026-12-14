import { sql } from 'kysely';
import type { Json } from '@docmost/db/types/db';
import { SYSTEM_PAGE_PROPERTY_TYPES } from '../../../core/page/page-property.constants';

export type VerificationProperty = {
  id: string;
  name: string;
  type: string;
  typeOptions: Json;
  value: Json;
  position: string;
};

export function storedPagePropertyValue(definition: 'd' | 'p') {
  const value = sql.ref(`${definition}.value`);
  return sql<Json>`case when ${sql.ref(`${definition}.type`)} = 'checkbox'
    then coalesce(nullif(${value}, 'null'::jsonb), 'false'::jsonb)
    when ${sql.ref(`${definition}.type`)} = 'multiSelect' then nullif(${value}, '[]'::jsonb)
    else ${value} end`;
}

export function pagePropertySnapshot(pageId: string, workspaceId: string) {
  return sql<VerificationProperty[]>`(
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'type', p.type, 'typeOptions', p.type_options,
      'value', ${storedPagePropertyValue('p')}, 'position', p.position
    ) ORDER BY p.position COLLATE "C", p.id), '[]'::jsonb)
    FROM page_properties p
    WHERE p.page_id = ${pageId} AND p.workspace_id = ${workspaceId}
      AND p.type NOT IN (${sql.join(SYSTEM_PAGE_PROPERTY_TYPES)})
  )`;
}
