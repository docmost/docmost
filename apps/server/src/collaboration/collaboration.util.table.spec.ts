import { htmlToMarkdown } from '@docmost/editor-ext';
import { htmlToJson, jsonToHtml } from './collaboration.util';

const cell = (attrs: Record<string, unknown> = {}) => ({
  type: 'tableCell',
  attrs,
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }],
});

const tableHtml = (...rows: Record<string, unknown>[][]) =>
  jsonToHtml({
    type: 'doc',
    content: [
      {
        type: 'table',
        content: rows.map((content) => ({ type: 'tableRow', content })),
      },
    ],
  });

const columnCount = (html: string) => html.match(/<col /g)?.length ?? 0;

describe('table cell spans', () => {
  it.each([
    ['colspan', '3', 3],
    ['colspan', '100%', 100],
    ['colspan', '1000000', 1000],
    ['colspan', '0', 1],
    ['colspan', '-2', 1],
    ['colspan', 'all', 1],
    ['rowspan', '3', 3],
    ['rowspan', '1000000', 65534],
    ['rowspan', '0', 1],
  ])('reads %s="%s" as %d', (name, value, expected) => {
    const { content } = htmlToJson(
      `<table><tr><td ${name}="${value}">x</td></tr></table>`,
    );
    expect(content[0].content[0].content[0].attrs[name]).toBe(expected);
  });

  it('renders every column of a table with merged cells', () => {
    const html = tableHtml(
      [cell({ colspan: 3 })],
      [cell(), cell(), cell()],
      [cell({ colspan: 2, rowspan: 2 }), cell()],
      [cell()],
    );
    expect(columnCount(html)).toBe(3);
    expect(html).toContain('colspan="3"');
    expect(html).toContain('rowspan="2"');
  });

  it('keeps a very wide merged cell small', () => {
    const html = tableHtml([cell({ colspan: 20_000 })], [cell(), cell()]);
    expect(columnCount(html)).toBeLessThan(200);
    expect(htmlToMarkdown(html).length).toBeLessThan(2_000);
  });
});
