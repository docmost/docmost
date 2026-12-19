import type { Json } from '@docmost/db/types/db';

export type PageEditSource =
  | { source: 'editor' }
  | { source: 'docmost_ai' }
  | { source: 'mcp'; client?: 'claude' | 'chatgpt' | 'cursor' | 'vscode' };

export type PageAttribution = PageEditSource & { userId: string };

export function attributionKey(edit: PageAttribution): string {
  const client = edit.source === 'mcp' ? edit.client : undefined;
  return [edit.userId, edit.source, client].join(':');
}

export function mergeAttributions(
  pending: Json | undefined,
  edits: PageAttribution[],
): PageAttribution[] {
  const unique = new Map<string, PageAttribution>();
  for (const edit of (pending as PageAttribution[]) ?? []) {
    unique.set(attributionKey(edit), edit);
  }
  for (const edit of edits) unique.set(attributionKey(edit), edit);
  return [...unique.values()];
}

export function contributorIds(edits: PageAttribution[], legacyIds: string[] = []): string[] {
  return [...new Set([...edits.map((edit) => edit.userId), ...legacyIds])];
}
