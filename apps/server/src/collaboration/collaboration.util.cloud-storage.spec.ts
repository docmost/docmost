import { JSONContent } from '@tiptap/core';
import { htmlToJson, jsonToHtml, jsonToMarkdown, jsonToText } from './collaboration.util';

const boxFile = { itemId: '123', name: 'Launch plan.pdf', webUrl: 'https://app.box.com/file/123' };
const dropboxFile = { itemId: 'id:abc123', name: 'C# notes.pdf', webUrl: 'https://www.dropbox.com/scl/fi/abc/C%23%20notes.pdf?rlkey=xyz&dl=0' };
const doc = (type: string, attrs: Record<string, unknown>): JSONContent => ({
  type: 'doc', content: [{ type, attrs }],
});

describe('cloud storage editor blocks', () => {
  it('falls back safely for malformed dimensions from collaborative JSON', () => {
    const html = jsonToHtml(doc('cloudFile', { provider: 'box', items: [boxFile], width: { toString: false }, height: [] }));
    expect(html).toContain('width="800"');
    expect(html).toContain('height="600"');
  });

  it.each([['box', boxFile], ['dropbox', dropboxFile]] as const)(
    'preserves %s references through HTML without persisting provider response fields',
    (provider, item) => {
      const html = jsonToHtml(doc('cloudFile', { provider, items: [{ ...item, accessToken: 'secret', thumbnailUrl: 'https://private.test/thumbnail' }] }));
      const imported = htmlToJson(html);
      expect(imported.content[0].attrs).toMatchObject({ provider, items: [item] });
      expect(html).not.toContain('secret');
      expect(html).not.toContain('private.test');
    },
  );

  it('exports each selected file as a distinct safe link and search label', () => {
    const second = { itemId: '456', name: 'Budget.xlsx', webUrl: 'https://app.box.com/file/456' };
    const files = doc('cloudFile', { provider: 'box', items: [boxFile, second] });
    expect(jsonToMarkdown(files)).toBe('[Launch plan.pdf](https://app.box.com/file/123)\n\n[Budget.xlsx](https://app.box.com/file/456)');
    expect(jsonToText(files)).toContain('Launch plan.pdf');
    expect(jsonToText(files)).toContain('Budget.xlsx');
  });

  it.each([
    'javascript:alert(1)',
    'https://app.box.com.evil.test/file/123',
    'https://app.box.com@evil.test/file/123',
    'https://user:secret@app.box.com/file/123',
    'https://app.box.com:8443/file/123',
    'https://www.dropbox.com/home/secret',
  ])('drops unsafe or mismatched file URLs: %s', (webUrl) => {
    const html = jsonToHtml(doc('cloudFile', { provider: 'box', items: [{ ...boxFile, webUrl, name: 'Private' }] }));
    expect(html).not.toContain('<a');
    expect(html).not.toContain('Private');
  });

  it('rejects unsupported providers and malformed references instead of turning them into links', () => {
    expect(jsonToHtml(doc('cloudFile', { provider: 'other', items: [boxFile] }))).not.toContain('<a');
    expect(jsonToHtml(doc('cloudFile', { provider: 'box', items: [{ ...boxFile, itemId: '' }, null, 'wrong'] }))).not.toContain('<a');
  });

  it('round trips a folder view and exports a link without querying the provider', () => {
    const attrs = { provider: 'box', itemId: '99', name: 'Project library', webUrl: 'https://app.box.com/folder/99', view: 'gallery' };
    const folder = doc('cloudFolder', attrs);
    expect(htmlToJson(jsonToHtml(folder)).content[0].attrs).toMatchObject(attrs);
    expect(jsonToMarkdown(folder)).toBe('[Project library](https://app.box.com/folder/99)');
  });

  it('renders an invalid folder URL only as its authored label', () => {
    const html = jsonToHtml(doc('cloudFolder', { provider: 'dropbox', itemId: 'id:folder', name: 'Reports', webUrl: 'javascript:alert(1)' }));
    expect(html).toContain('Reports');
    expect(html).not.toContain('<a');
    expect(html).not.toContain('javascript:');
  });
});
