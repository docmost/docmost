export function getSpaceAuditName(
  changes: { before?: Record<string, any>; after?: Record<string, any> } | null,
): string | null {
  const name = [changes?.before?.name, changes?.after?.name].find(
    (value) => typeof value === 'string',
  );
  return typeof name === 'string' ? name : null;
}
