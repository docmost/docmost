import { createWriteStream, promises as fs } from 'fs';
import { pipeline } from 'node:stream/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import * as Y from 'yjs';
import { TiptapTransformer } from '@hocuspocus/transformer';
import { FileImportTaskService } from './file-import-task.service';
import { ImportService } from './import.service';
import { ExportFormat } from '../../export/dto/export-dto';
import { ExportService } from '../../export/export.service';
import { extractZip } from '../utils/file.utils';

// ESM only, which Jest does not transform here
jest.mock('@sindresorhus/slugify', () => ({ default: (text: string) => text }));
jest.mock('p-limit', () => jest.fn());

const USER_ID = '019a5000-0000-7000-8000-000000000011';
const WORKSPACE_ID = '019a5000-0000-7000-8000-000000000012';
const SPACE_ID = '019a5000-0000-7000-8000-000000000013';

const FILES = {
  'Alpha.md': '# Alpha\n\n```html-block\n<p>alpha</p>\n```\n',
  'Beta.md': [
    '# Beta',
    '',
    '```html-block',
    '<p>beta one</p>',
    '```',
    '',
    '```html-block',
    '<p>beta two</p>',
    '```',
  ].join('\n'),
};

function findNodes(json: any, type: string): any[] {
  return [
    ...(json?.type === type ? [json] : []),
    ...(json?.content ?? []).flatMap((child: any) => findNodes(child, type)),
  ];
}

async function buildService(
  role: string,
  deactivatedAt: Date | null = null,
  files: Record<string, string> = FILES,
) {
  const extractDir = await fs.mkdtemp(join(tmpdir(), 'zip-import-'));
  for (const [name, content] of Object.entries(files)) {
    await fs.mkdir(dirname(join(extractDir, name)), { recursive: true });
    await fs.writeFile(join(extractDir, name), content);
  }

  const writes: string[] = [];
  const insertedPages: any[] = [];
  const trx = {
    insertInto: (table: string) => ({
      values: (row: any) => ({
        execute: async () => {
          writes.push(table);
          insertedPages.push(row);
        },
      }),
    }),
  };
  // only the space lookup and the transaction the generic import runs
  const db = {
    selectFrom: () => ({
      select: () => ({
        where: () => ({ executeTakeFirst: async () => ({ slug: 'general' }) }),
      }),
    }),
    transaction: () => ({ execute: (callback: any) => callback(trx) }),
  };
  const userRepo = {
    findById: jest.fn(async () => ({
      id: USER_ID,
      role,
      deactivatedAt,
      deletedAt: null,
    })),
  };
  const importService = new ImportService(
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    {
      findById: async () => ({
        id: WORKSPACE_ID,
        plan: null,
        licenseKey: 'license-key',
        settings: { htmlBlocks: { enabled: true } },
      }),
    } as any,
    userRepo as any,
    {} as any,
    { hasFeature: () => true } as any,
    {} as any,
    { isDisableHtmlBlocks: () => false } as any,
  );
  const htmlBlockRepo = {
    insertMany: jest.fn(async (rows: any[], _trx?: unknown) => {
      writes.push(`htmlBlocks x${rows.length}`);
    }),
  };
  const service = new FileImportTaskService(
    {} as any,
    importService,
    { nextPagePosition: async () => 'a0' } as any,
    { insertBacklink: jest.fn() } as any,
    db as any,
    { processAttachments: async ({ html }: { html: string }) => html } as any,
    {} as any,
    { emit: jest.fn() } as any,
    { logBatchWithContext: jest.fn() } as any,
    htmlBlockRepo as any,
    null,
  );
  const fileTask = {
    id: 'file-task-1',
    source: 'generic',
    spaceId: SPACE_ID,
    workspaceId: WORKSPACE_ID,
    creatorId: USER_ID,
  } as any;

  return {
    service,
    db,
    extractDir,
    fileTask,
    trx,
    writes,
    insertedPages,
    userRepo,
    htmlBlockRepo,
  };
}

describe('FileImportTaskService html blocks', () => {
  let extractDir: string | undefined;

  afterEach(async () => {
    if (extractDir) await fs.rm(extractDir, { recursive: true, force: true });
    extractDir = undefined;
  });

  it.each([ExportFormat.HTML, ExportFormat.Markdown])(
    'round trips separate %s block files in a nested page and an empty task',
    async (format) => {
      const ctx = await buildService('owner', null, {});
      extractDir = ctx.extractDir;
      const first = '019a5000-0000-7000-8000-000000000014';
      const second = '019a5000-0000-7000-8000-000000000015';
      const source =
        '<!doctype html>\r\n<title>Café</title>\r\n<p>one<br>two &amp; three</p>\n';
      const block = (htmlBlockId: string) => ({
        type: 'htmlBlock',
        attrs: { htmlBlockId, width: 580, height: 360 },
      });
      const parent = {
        id: 'parent',
        slugId: 'parent',
        workspaceId: WORKSPACE_ID,
        title: 'HTML blocks',
        parentPageId: null,
        content: { type: 'doc', content: [block(first), block(second)] },
      };
      const child = {
        ...parent,
        id: 'child',
        slugId: 'child',
        title: 'Child page',
        parentPageId: parent.id,
        content: {
          type: 'doc',
          content: [
            {
              type: 'taskList',
              content: [
                {
                  type: 'taskItem',
                  attrs: { checked: true },
                  content: [{ type: 'paragraph' }, block(second)],
                },
              ],
            },
          ],
        },
      };
      const exporter = new ExportService(
        { getPageAndDescendants: async () => [parent, child] } as any,
        {} as any,
        ctx.db as any,
        {} as any,
        {} as any,
        { getUrl: () => 'https://example.com' } as any,
        {} as any,
        {} as any,
        {
          findByIds: async () => [
            { id: first, pageId: parent.id, content: source },
            { id: second, pageId: child.id, content: '<p>child</p>' },
          ],
        } as any,
      );
      const result = await exporter.exportPages(parent.id, format, false, true);
      if (result.type !== 'zip') throw new Error('expected a zip');
      const archive = join(extractDir, 'export.zip');
      await pipeline(result.stream, createWriteStream(archive));
      await extractZip(archive, extractDir);
      await ctx.service.processGenericImport({
        extractDir,
        fileTask: ctx.fileTask,
      });

      expect(ctx.insertedPages.map((page) => page.title)).toEqual([
        'HTML blocks',
        'Child page',
      ]);
      const [root, nested] = ctx.insertedPages;
      expect(nested.parentPageId).toBe(root.id);
      const [task] = findNodes(nested.content, 'taskItem');
      expect(task.attrs.checked).toBe(true);
      expect(task.content.map((node: any) => node.type)).toEqual([
        'paragraph',
        'htmlBlock',
      ]);
      expect(findNodes(root.content, 'htmlBlock')).toHaveLength(1);
      const rows = ctx.htmlBlockRepo.insertMany.mock.calls.flatMap(
        ([values]) => values,
      );
      expect(rows).toEqual([
        expect.objectContaining({ pageId: root.id, content: source }),
        expect.objectContaining({ pageId: nested.id, content: '<p>child</p>' }),
      ]);
      for (const [i, page] of ctx.insertedPages.entries()) {
        const ydoc = new Y.Doc();
        Y.applyUpdate(ydoc, page.ydoc);
        const state = TiptapTransformer.fromYdoc(ydoc, 'default');
        expect(findNodes(state, 'htmlBlock')[0].attrs).toMatchObject({
          htmlBlockId: rows[i].id,
          width: 580,
          height: 360,
        });
        expect([first, second]).not.toContain(rows[i].id);
      }
    },
  );

  it('keeps the exact file as code when authoring is disabled, and unrelated HTML as a page', async () => {
    const href = 'HTML%20blocks/html-block-1.html';
    const ctx = await buildService('owner', new Date(), {
      'Notes.md': `# Notes\n\n[html-block-1.html](${href})`,
      'HTML blocks/html-block-1.html': '<p>One\nTwo</p>\n',
      'Other.html': '<h1>Other</h1>',
      'docmost-metadata.json': JSON.stringify({
        source: 'docmost',
        pages: {
          'Notes.md': { htmlBlocks: [{ href }, { href: 'Other.html' }] },
          'Other.html': {},
        },
      }),
    });
    extractDir = ctx.extractDir;
    await ctx.service.processGenericImport({
      extractDir,
      fileTask: ctx.fileTask,
    });
    expect(ctx.insertedPages.map((page) => page.title)).toEqual([
      'Notes',
      'Other',
    ]);
    const [code] = findNodes(ctx.insertedPages[0].content, 'codeBlock');
    expect(code.attrs.language).toBe('html');
    expect(code.content[0].text).toBe('<p>One\nTwo</p>\n');
    expect(
      ctx.htmlBlockRepo.insertMany.mock.calls.flatMap(([rows]) => rows),
    ).toEqual([]);
  });

  it('rejects a linked HTML file over 2 MB before importing the page', async () => {
    const href = 'HTML%20blocks/html-block-1.html';
    const source = 'é'.repeat(1024 * 1024) + '!';
    const ctx = await buildService('owner', null, {
      'Page.md': `# Page\n\n[html-block-1.html](${href})`,
      'HTML blocks/html-block-1.html': source,
      'docmost-metadata.json': JSON.stringify({
        source: 'docmost',
        pages: { 'Page.md': { htmlBlocks: [{ href }] } },
      }),
    });
    extractDir = ctx.extractDir;
    await expect(
      ctx.service.processGenericImport({ extractDir, fileTask: ctx.fileTask }),
    ).rejects.toThrow('HTML is larger than 2 MB');
    expect(ctx.insertedPages).toHaveLength(0);
    expect(ctx.htmlBlockRepo.insertMany).not.toHaveBeenCalled();
  });

  it('restores an empty file once and leaves missing or unrelated links alone', async () => {
    const href = 'HTML%20blocks/html-block-1.html';
    const missing = 'HTML%20blocks/html-block-2.html';
    const ctx = await buildService('owner', null, {
      'Page.md': [
        '# Page',
        `Inline [reference](${href})`,
        `[html-block-1.html](${href})`,
        `[Another link](${href})`,
        `[Absent](${missing})`,
      ].join('\n\n'),
      'HTML blocks/html-block-1.html': '',
      'docmost-metadata.json': JSON.stringify({
        source: 'docmost',
        pages: { 'Page.md': { htmlBlocks: [{ href }, { href: missing }] } },
      }),
    });
    extractDir = ctx.extractDir;
    await ctx.service.processGenericImport({
      extractDir,
      fileTask: ctx.fileTask,
    });
    expect(ctx.insertedPages).toHaveLength(1);
    const [page] = ctx.insertedPages;
    expect(page.content.content.map((node: any) => node.type)).toEqual([
      'paragraph',
      'htmlBlock',
      'paragraph',
      'paragraph',
    ]);
    expect(page.textContent).toContain('Another link');
    expect(page.textContent).toContain('Absent');
    expect(ctx.htmlBlockRepo.insertMany.mock.calls[0][0]).toEqual([
      expect.objectContaining({ content: '', pageId: page.id }),
    ]);
  });

  it('turns html-block code into blocks owned by each imported page', async () => {
    const ctx = await buildService('owner');
    extractDir = ctx.extractDir;

    await ctx.service.processGenericImport({
      extractDir,
      fileTask: ctx.fileTask,
    });

    expect(ctx.userRepo.findById).toHaveBeenCalledTimes(1);
    const [alpha, beta] = ctx.insertedPages;
    expect([alpha.title, beta.title]).toEqual(['Alpha', 'Beta']);
    const blockIds = (doc: any) =>
      findNodes(doc, 'htmlBlock').map((n) => n.attrs.htmlBlockId);
    const [alphaId] = blockIds(alpha.content);
    const [betaOneId, betaTwoId] = blockIds(beta.content);
    expect(findNodes(alpha.content, 'codeBlock')).toEqual([]);
    expect(findNodes(beta.content, 'codeBlock')).toEqual([]);
    const row = (id: string, pageId: string, content: string) => ({
      id,
      workspaceId: WORKSPACE_ID,
      pageId,
      content,
      creatorId: USER_ID,
    });
    expect(ctx.htmlBlockRepo.insertMany.mock.calls).toEqual([
      [[row(alphaId, alpha.id, '<p>alpha</p>')], ctx.trx],
      [
        [
          row(betaOneId, beta.id, '<p>beta one</p>'),
          row(betaTwoId, beta.id, '<p>beta two</p>'),
        ],
        ctx.trx,
      ],
    ]);
    expect(ctx.writes).toEqual([
      'pages',
      'htmlBlocks x1',
      'pages',
      'htmlBlocks x2',
    ]);
    expect(beta.textContent).not.toContain('beta one');
    const ydoc = new Y.Doc();
    Y.applyUpdate(ydoc, beta.ydoc);
    expect(blockIds(TiptapTransformer.fromYdoc(ydoc, 'default'))).toEqual([
      betaOneId,
      betaTwoId,
    ]);
  });

  it.each([
    ['a deactivated owner', 'owner', new Date()],
  ])('keeps html code and inserts no block for %s', async (_label, role, deactivatedAt) => {
    const ctx = await buildService(role, deactivatedAt);
    extractDir = ctx.extractDir;

    await ctx.service.processGenericImport({
      extractDir,
      fileTask: ctx.fileTask,
    });

    expect(ctx.insertedPages).toHaveLength(2);
    for (const page of ctx.insertedPages) {
      expect(findNodes(page.content, 'htmlBlock')).toEqual([]);
      const languages = findNodes(page.content, 'codeBlock').map(
        (n) => n.attrs.language,
      );
      expect(languages.length).toBeGreaterThan(0);
      expect(languages.every((language) => language === 'html')).toBe(true);
    }
    expect(
      ctx.htmlBlockRepo.insertMany.mock.calls.flatMap(([rows]) => rows),
    ).toEqual([]);
  });
});
