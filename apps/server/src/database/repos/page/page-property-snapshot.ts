import { sql } from 'kysely';
import type { Json } from '@docmost/db/types/db';

export type VerificationProperty = {
  id: string;
  name: string;
  type: string;
  typeOptions: Json;
  value: Json;
  position: string;
};

// Unset checkboxes on older pages have the same value as a newly unchecked box.
export function storedPagePropertyValue(definition: 'd' | 'p') {
  const value = sql`r.cells -> ${sql.ref(`${definition}.id`)}`;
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
    FROM base_properties p
    LEFT JOIN base_rows r ON r.metadata_page_id = p.metadata_page_id
      AND r.workspace_id = p.workspace_id AND r.scope = 'page' AND r.deleted_at IS NULL
    WHERE p.metadata_page_id = ${pageId} AND p.workspace_id = ${workspaceId}
      AND p.scope = 'page' AND p.deleted_at IS NULL
  )`;
}

// A missing snapshot can only be recovered while its decision still certifies the page.
export function certifiedPropertySnapshot(pageId: string, workspaceId: string) {
  return sql<
    VerificationProperty[]
  >`COALESCE(verified_properties, ${pagePropertySnapshot(pageId, workspaceId)})`;
}
