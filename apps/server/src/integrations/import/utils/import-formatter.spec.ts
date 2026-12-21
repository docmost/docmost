import { ImportService } from '../services/import.service';
import { formatImportHtml } from './import-formatter';

jest.mock('@sindresorhus/slugify', () => ({
  __esModule: true,
  default: (title: string) => title.toLowerCase(),
}));

const CHILD_FILE = 'Child fedcba9876543210fedcba9876543210.html';

const toDoc = (html: string) => ImportService.prototype.processHTML(html);

function formatPage(html: string) {
  return formatImportHtml({
    html,
    currentFilePath: 'Parent 0123456789abcdef0123456789abcdef.html',
    filePathToPageMetaMap: new Map([
      [CHILD_FILE, { id: 'child-page', title: 'Child', slugId: 'child' }],
    ]),
    creatorId: 'user',
    sourcePageId: 'parent-page',
    workspaceId: 'workspace',
  });
}

function nodesOfType(node: any, type: string): any[] {
  const own = node.type === type ? [node] : [];
  return own.concat(...(node.content ?? []).map((child) => nodesOfType(child, type)));
}

const text = (node: any): string =>
  node.text ?? (node.content ?? []).map(text).join('');

describe('Notion callouts', () => {
  it('converts a callout from a current export with its emoji', async () => {
    const doc = await toDoc(
      '<aside class="block-color-gray_background callout" data-notion-callout="" ' +
        'data-notion-callout-background="gray_background" data-notion-callout-icon="⚠️" ' +
        'style="white-space:pre-wrap;display:flex">' +
        '<div style="font-size:1.5em"><span class="icon" data-emoji="⚠️"></span></div>' +
        '<div style="width:100%"><p>First</p><p>Second</p></div></aside>',
    );

    expect(doc.content).toMatchObject([
      {
        type: 'callout',
        attrs: { type: 'info', icon: '⚠️' },
        content: [
          { type: 'paragraph', content: [{ text: 'First' }] },
          { type: 'paragraph', content: [{ text: 'Second' }] },
        ],
      },
    ]);
  });

  it('keeps every block of a callout that has no icon', async () => {
    const doc = await toDoc(
      '<aside class="callout" data-notion-callout="" style="white-space:pre-wrap;display:flex">' +
        '<div style="width:100%"><h3>Title</h3><p>Body</p>' +
        '<div class="column-list"><div class="column"><p>Left</p></div>' +
        '<div class="column"><p>Right</p></div></div></div></aside>',
    );

    expect(doc.content).toHaveLength(1);
    expect(doc.content[0].type).toBe('callout');
    expect(doc.content[0].attrs.icon).toBeNull();
    expect(doc.content[0].content.map((node) => node.type)).toEqual([
      'heading',
      'paragraph',
      'columns',
    ]);
    expect(text(doc.content[0])).toBe('TitleBodyLeftRight');
  });

  it('keeps text written straight into an older figure callout', async () => {
    const doc = await toDoc(
      '<figure class="block-color-gray_background callout" style="white-space:pre-wrap;display:flex">' +
        '<div style="font-size:1.5em"><span class="icon">💡</span></div>' +
        '<div style="width:100%">Remember <strong>this</strong>.</div></figure>',
    );

    expect(doc.content).toMatchObject([
      {
        type: 'callout',
        attrs: { icon: '💡' },
        content: [
          {
            type: 'paragraph',
            content: [
              { text: 'Remember ' },
              { text: 'this', marks: [{ type: 'bold' }] },
              { text: '.' },
            ],
          },
        ],
      },
    ]);
  });

  it('drops an image icon', async () => {
    const doc = await toDoc(
      '<aside class="callout" data-notion-callout="">' +
        '<div style="font-size:1.5em"><img class="icon" src="https://www.notion.so/icons/info.svg"/></div>' +
        '<div style="width:100%"><p>Body</p></div></aside>',
    );

    expect(doc.content).toMatchObject([
      {
        type: 'callout',
        attrs: { icon: null },
        content: [{ type: 'paragraph', content: [{ text: 'Body' }] }],
      },
    ]);
  });

  it('keeps all of a callout that is not in Notion layout', async () => {
    const doc = await toDoc(
      '<aside class="callout"><div class="title"><img class="icon" src="https://example.com/info.svg"/> Note</div>' +
        '<p>Body</p></aside>',
    );

    expect(doc.content).toHaveLength(1);
    expect(doc.content[0].type).toBe('callout');
    expect(text(doc.content[0])).toContain('Note');
    expect(text(doc.content[0])).toContain('Body');
    expect(nodesOfType(doc, 'image')).toHaveLength(1);
  });
});

describe('Notion columns', () => {
  const block = (html: string) =>
    `<div style="display:contents" dir="auto">${html}</div>`;
  const columnList = (...columns: string[][]) =>
    '<div class="column-list" data-notion-column-list="" dir="auto">' +
    columns
      .map((blocks) =>
        block(
          `<div style="width:50%" class="column" dir="auto">${blocks.map(block).join('')}</div>`,
        ),
      )
      .join('') +
    '</div>';
  const paragraph = (value: string) => ({
    type: 'paragraph',
    content: [{ text: value }],
  });
  const column = (...content: object[]) => ({ type: 'column', content });

  it('converts each column of a current export', async () => {
    const doc = await toDoc(
      columnList(['<p>Left</p>', '<p>More</p>'], ['<p>Right</p>']),
    );

    expect(doc.content).toMatchObject([
      {
        type: 'columns',
        attrs: { layout: 'two_equal' },
        content: [
          column(paragraph('Left'), paragraph('More')),
          column(paragraph('Right')),
        ],
      },
    ]);
  });

  it('keeps columns placed inside a column', async () => {
    const doc = await toDoc(
      columnList(
        ['<p>Left</p>', columnList(['<p>Inner left</p>'], ['<p>Inner right</p>'])],
        ['<p>Right</p>'],
      ),
    );

    expect(doc.content).toMatchObject([
      {
        type: 'columns',
        attrs: { layout: 'two_equal' },
        content: [
          column(paragraph('Left'), {
            type: 'columns',
            content: [
              column(paragraph('Inner left')),
              column(paragraph('Inner right')),
            ],
          }),
          column(paragraph('Right')),
        ],
      },
    ]);
  });

  it('keeps the blocks of a single column', async () => {
    const doc = await toDoc(columnList(['<p>One</p>', '<p>Two</p>']));

    expect(doc.content).toMatchObject([paragraph('One'), paragraph('Two')]);
  });
});

describe('Notion to-do lists', () => {
  const toDo = (checked: boolean, label: string, nested = '') =>
    '<div style="display:contents" dir="auto"><ul class="to-do-list"><li>' +
    `<div class="checkbox checkbox-${checked ? 'on' : 'off'}"></div> ` +
    `<span class="to-do-children-${checked ? 'checked' : 'unchecked'}">${label}</span>` +
    `<div class="indented">${nested}</div></li></ul></div>`;

  it('keeps the formatting of a to-do', async () => {
    const doc = await toDoc(toDo(false, 'Buy <strong>milk</strong>'));

    expect(doc.content).toMatchObject([
      {
        type: 'taskList',
        content: [
          {
            type: 'taskItem',
            attrs: { checked: false },
            content: [
              {
                type: 'paragraph',
                content: [
                  { text: 'Buy ' },
                  { text: 'milk', marks: [{ type: 'bold' }] },
                ],
              },
            ],
          },
        ],
      },
    ]);
  });

  it('keeps the blocks nested under a to-do', async () => {
    const doc = await toDoc(
      toDo(
        false,
        'Plan',
        '<p>Details</p><ul class="bulleted-list"><li>Note</li></ul>' +
          toDo(true, 'Book a room'),
      ),
    );

    expect(doc.content).toHaveLength(1);
    const [item] = doc.content[0].content;
    expect(doc.content[0].content).toHaveLength(1);
    expect(item.attrs.checked).toBe(false);
    expect(item.content.map((node) => node.type)).toEqual([
      'paragraph',
      'paragraph',
      'bulletList',
      'taskList',
    ]);
    expect(text(item.content[0])).toBe('Plan');
    expect(text(item.content[2])).toBe('Note');
    expect(item.content[3]).toMatchObject({
      type: 'taskList',
      content: [{ type: 'taskItem', attrs: { checked: true } }],
    });
    expect(text(item.content[3])).toBe('Book a room');
  });
});

describe('Notion page icons', () => {
  it.each([
    ['an emoji attribute', '<span class="icon" data-emoji="🚀"></span>'],
    ['text', '<span class="icon">🚀</span>'],
  ])('reads the page icon from %s', async (_, icon) => {
    const { pageIcon } = await formatPage(
      `<header><div class="page-header-icon undefined">${icon}</div>` +
        '<h1 class="page-title">Launch</h1></header><p>Body</p>',
    );

    expect(pageIcon).toBe('🚀');
  });

  it.each([
    [
      'a link-to-page block with an image icon',
      `<figure class="link-to-page"><a href="${CHILD_FILE}">` +
        '<img class="icon" src="https://www.notion.so/icons/document_gray.svg"/>Child</a></figure>',
    ],
    [
      'a link-to-page block with an emoji icon',
      `<figure class="link-to-page"><a href="${CHILD_FILE}">` +
        '<span class="icon" data-emoji="📄"></span>Child</a></figure>',
    ],
    [
      'a link-to-page block with a text emoji icon',
      `<figure class="link-to-page"><a href="${CHILD_FILE}">` +
        '<span class="icon">📄</span>Child</a></figure>',
    ],
    [
      'a database row',
      '<table><tbody><tr><td class="cell-title">' +
        `<a href="${CHILD_FILE}" data-notion-page-id="1a2b">` +
        '<img class="icon notion-static-icon" src="https://www.notion.so/icons/document_gray.svg"/>Child</a>' +
        '</td></tr></tbody></table>',
    ],
  ])('turns %s into a page mention without the icon', async (_, html) => {
    const { html: formatted } = await formatPage(html);
    const doc = await toDoc(formatted);

    expect(nodesOfType(doc, 'image')).toHaveLength(0);
    expect(nodesOfType(doc, 'mention')).toMatchObject([
      { attrs: { entityId: 'child-page', label: 'Child' } },
    ]);
  });
});

describe('Notion tabs', () => {
  const tabs = (...pages: string[]) =>
    `<div class="tab" data-notion-tab-container="" dir="ltr">${pages.join('')}</div>`;
  const tabPage = (label: string, body: string) =>
    '<details open="" class="tab-page" data-notion-tab-page="">' +
    `<summary>${label}</summary><div class="indented">${body}</div></details>`;
  const tab = (label: string, panel: object[]) => ({
    type: 'tab',
    content: [
      { type: 'tabLabel', content: [{ type: 'text', text: label }] },
      { type: 'tabPanel', content: panel },
    ],
  });

  it('converts each tab with its label and content', async () => {
    const doc = await toDoc(
      tabs(
        tabPage('Tab 1', '<p>First</p>'),
        tabPage(
          'Tab 2',
          '<aside class="callout" data-notion-callout="" data-notion-callout-icon="💡">' +
            '<div style="font-size:1.5em"><span class="icon" data-emoji="💡"></span></div>' +
            '<div style="width:100%"><p>Hey</p></div></aside>',
        ),
        tabPage(
          'Tab 3',
          '<div class="column-list"><div style="width:50%" class="column"><p>Left</p></div>' +
            '<div style="width:50%" class="column"><p>Right</p></div></div>',
        ),
      ),
    );

    expect(doc.content).toMatchObject([
      {
        type: 'tabs',
        content: [
          tab('Tab 1', [{ type: 'paragraph', content: [{ text: 'First' }] }]),
          tab('Tab 2', [{ type: 'callout', attrs: { icon: '💡' } }]),
          tab('Tab 3', [{ type: 'columns' }]),
        ],
      },
    ]);
    expect(text(doc.content[0].content[1])).toBe('Tab 2Hey');
    expect(text(doc.content[0].content[2])).toBe('Tab 3LeftRight');
  });

  it('keeps an empty tab', async () => {
    const doc = await toDoc(
      tabs(tabPage('Empty', ''), tabPage('Full', '<p>Body</p>')),
    );

    expect(doc.content).toMatchObject([
      {
        type: 'tabs',
        content: [
          tab('Empty', [{ type: 'paragraph' }]),
          tab('Full', [{ type: 'paragraph', content: [{ text: 'Body' }] }]),
        ],
      },
    ]);
  });

  it('keeps tabs inside a toggle', async () => {
    const doc = await toDoc(
      '<ul class="toggle"><li><details open=""><summary>More</summary>' +
        tabs(tabPage('Tab 1', '<p>First</p>'), tabPage('Tab 2', '<p>Second</p>')) +
        '</details></li></ul>',
    );

    expect(doc.content).toMatchObject([
      {
        type: 'details',
        content: [
          { type: 'detailsSummary', content: [{ text: 'More' }] },
          {
            type: 'detailsContent',
            content: [
              {
                type: 'tabs',
                content: [
                  tab('Tab 1', [{ type: 'paragraph', content: [{ text: 'First' }] }]),
                  tab('Tab 2', [{ type: 'paragraph', content: [{ text: 'Second' }] }]),
                ],
              },
            ],
          },
        ],
      },
    ]);
  });
});

describe('Notion toggles', () => {
  const block = (html: string) =>
    `<div style="display:contents" dir="auto">${html}</div>`;
  const toggle = (title: string, ...blocks: string[]) =>
    `<ul class="toggle"><li><details open=""><summary>${title}</summary>` +
    `${blocks.map(block).join('')}</details></li></ul>`;
  const toggleHeading = (title: string, body: string) =>
    '<details open="" class="" dir="auto">' +
    '<summary style="font-weight:600;font-size:1.5em;line-height:1.3;margin:0">' +
    `<h2 style="display:inline-block">${title}</h2></summary>` +
    `<div class="indented">${body}</div></details>`;
  const paragraph = (value: string) => ({
    type: 'paragraph',
    content: [{ text: value }],
  });
  const details = (title: string, content: object[]) => ({
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [{ text: title }] },
      { type: 'detailsContent', content },
    ],
  });

  it('keeps every block of a toggle inside it', async () => {
    const { html } = await formatPage(
      block(toggle('Title', '<p>One</p>', '<p>Two</p>', '<h3>Three</h3>')),
    );
    const doc = await toDoc(html);

    expect(doc.content).toMatchObject([
      details('Title', [
        paragraph('One'),
        paragraph('Two'),
        { type: 'heading', content: [{ text: 'Three' }] },
      ]),
    ]);
  });

  it('keeps every block of a toggle in a list item', async () => {
    const doc = await toDoc(
      '<ul class="bulleted-list"><li style="list-style-type:disc">Item' +
        block(toggle('Title', '<p>One</p>', '<p>Two</p>')) +
        '</li></ul>',
    );

    expect(doc.content).toMatchObject([
      {
        type: 'bulletList',
        content: [
          {
            type: 'listItem',
            content: [
              paragraph('Item'),
              details('Title', [paragraph('One'), paragraph('Two')]),
            ],
          },
        ],
      },
    ]);
  });

  it.each([
    ['toggle', toggle('Inner', '<p>Inner body</p>')],
    ['toggle heading', toggleHeading('Inner', '<p>Inner body</p>')],
  ])('keeps a nested %s inside its parent', async (_, inner) => {
    const doc = await toDoc(block(toggle('Outer', '<p>Outer body</p>', inner)));

    expect(doc.content).toMatchObject([
      details('Outer', [
        paragraph('Outer body'),
        details('Inner', [paragraph('Inner body')]),
      ]),
    ]);
  });

  it.each([
    ['a current export', toggleHeading('Title', '<p>One</p><p>Two</p>')],
    [
      'an older export',
      '<details open=""><summary style="font-weight:600;font-size:1.5em;line-height:1.3;margin:0">' +
        `Title</summary><div class="indented">${block('<p>One</p>')}${block('<p>Two</p>')}</div></details>`,
    ],
  ])('keeps the title and body of a toggle heading from %s', async (_, html) => {
    const doc = await toDoc(block(html));

    expect(doc.content).toMatchObject([
      details('Title', [paragraph('One'), paragraph('Two')]),
    ]);
  });
});
