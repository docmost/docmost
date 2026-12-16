// Static serializers have no Base configuration. They can always preserve the
// original view link; the interactive embed can use its exact native view.
export function getNotionViewFallback(
  attrs: Record<string, unknown>,
  views?: readonly { id: string; config?: unknown }[],
): { href: string; title: string } | undefined {
  const href = attrs.sourceViewUrl;
  if (typeof href !== 'string' || !/^https:\/\/www\.notion\.so\/[\da-f]{32}\?v=[\da-f]{32}$/i.test(href)) return;
  const view = views?.find(v => v.id === attrs.viewId);
  const filter = (view?.config as { filter?: { children?: unknown[] } } | undefined)?.filter;
  if (view && (!attrs.requireViewFilter || (Array.isArray(filter?.children) && filter.children.length))) return;
  return { href, title: typeof attrs.sourceViewTitle === 'string' && attrs.sourceViewTitle || 'Notion view' };
}
