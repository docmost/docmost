import { contributorIds, mergeAttributions, PageAttribution } from './page-edit-source';

it('keeps distinct sources per person but credits each person only once', () => {
  const saved: PageAttribution[] = [
    { userId: 'a', source: 'editor' },
    { userId: 'a', source: 'docmost_ai' },
    { userId: 'a', source: 'mcp', client: 'claude' },
  ];
  const batch: PageAttribution[] = [
    { userId: 'a', source: 'docmost_ai' },
    { userId: 'a', source: 'mcp', client: 'claude' },
    { userId: 'a', source: 'mcp', client: 'chatgpt' },
    { userId: 'b', source: 'mcp' },
  ];
  const result = mergeAttributions(saved, batch);
  expect(result).toEqual([...saved, ...batch.slice(2)]);
  expect(contributorIds(result)).toEqual(['a', 'b']);
});
