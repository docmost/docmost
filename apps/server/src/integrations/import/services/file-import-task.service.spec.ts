import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import * as JSZip from 'jszip';
import type { FileTask, InsertablePage } from '@docmost/db/types/entity.types';
import { FileImportSource, FileTaskStatus } from '../utils/file.utils';
import { FileImportTaskService } from './file-import-task.service';
import { ImportAttachmentService } from './import-attachment.service';
import { ImportService } from './import.service';

jest.mock('p-limit', () => ({
  __esModule: true,
  default: () => (task: () => Promise<void>) => task(),
}));
jest.mock('@sindresorhus/slugify', () => ({
  __esModule: true,
  default: (title: string) => title.toLowerCase(),
}));

const PARENT_ID = '0123456789abcdef0123456789abcdef';
const CHILD_ID = 'fedcba9876543210fedcba9876543210';

function notionHtmlPage(title: string, body: string): string {
  return (
    `<html><head><meta charset="utf-8"/><title>${title}</title></head><body>` +
    `<article class="page sans"><header><h1 class="page-title">${title}</h1></header>` +
    `<div class="page-body">${body}</div></article></body></html>`
  );
}

async function importArchive(
  files: Record<string, string>,
  source: FileImportSource,
) {
  const extractDir = await mkdtemp(join(tmpdir(), 'docmost-import-tree-'));
  const pages: InsertablePage[] = [];
  const backlinks: { sourcePageId: string; targetPageId: string }[] = [];
  const trx = {
    insertInto: () => ({
      values: (page: InsertablePage) => ({
        execute: async () => pages.push(page),
      }),
    }),
  };
  const db = {
    selectFrom: () => ({
      select: () => ({
        where: () => ({ executeTakeFirst: async () => ({ slug: 'space' }) }),
      }),
    }),
    transaction: () => ({
      execute: (callback: (trx: unknown) => Promise<unknown>) => callback(trx),
    }),
  };
  const service = new FileImportTaskService(
    null,
    new ImportService(
      null,
      null,
      null,
      null,
      null,
      { findById: async () => null } as any,
      { findById: async () => null } as any,
      null,
      null,
      null,
      null,
    ),
    { nextPagePosition: async () => 'a0' } as any,
    { insertBacklink: async (rows) => backlinks.push(...rows) } as any,
    db as any,
    new ImportAttachmentService(null, null, null),
    null,
    { emit: () => true } as any,
    { logBatchWithContext: () => undefined } as any,
    { insertMany: jest.fn() } as any,
    null,
  );

  try {
    for (const [relPath, content] of Object.entries(files)) {
      await mkdir(dirname(join(extractDir, relPath)), { recursive: true });
      await writeFile(join(extractDir, relPath), content);
    }
    await service.processGenericImport({
      extractDir,
      fileTask: {
        id: 'file-task',
        source,
        spaceId: 'space',
        workspaceId: 'workspace',
        creatorId: 'user',
      } as FileTask,
    });
  } finally {
    await rm(extractDir, { recursive: true, force: true });
  }

  const byTitle = (title: string) => pages.find((page) => page.title === title);
  return { pages, backlinks, byTitle };
}

function mentionedPageIds(node: any): string[] {
  const own = node.type === 'mention' ? [node.attrs.entityId] : [];
  return own.concat(...(node.content ?? []).map(mentionedPageIds));
}

describe('importing an archive whose subpage folders lack the Notion id', () => {
  const htmlExport = {
    [`Parent ${PARENT_ID}.html`]: notionHtmlPage(
      'Parent',
      '<p>Parent text</p>' +
        `<figure class="link-to-page"><a href="Parent/Child%20${CHILD_ID}.html">Child</a></figure>`,
    ),
    [`Parent/Child ${CHILD_ID}.html`]: notionHtmlPage(
      'Child',
      `<p>Back to <a href="../Parent%20${PARENT_ID}.html">Parent</a></p>`,
    ),
  };

  const markdownExport = {
    [`Workshop Plan ${PARENT_ID}.md`]:
      '# Workshop Plan\n\nAgenda for the day.\n\n' +
      `[Breakout Rooms](Workshop%20Plan/Breakout%20Rooms%20${CHILD_ID}.md)\n`,
    [`Workshop Plan/Breakout Rooms ${CHILD_ID}.md`]:
      '# Breakout Rooms\n\n' +
      `Back to [Workshop Plan](../Workshop%20Plan%20${PARENT_ID}.md)\n`,
  };

  it.each([FileImportSource.Notion, FileImportSource.Generic])(
    'imports the parent once, with its content and its subpage (%s)',
    async (source) => {
      const { pages, byTitle } = await importArchive(htmlExport, source);

      expect(pages).toHaveLength(2);
      expect(byTitle('Parent')).toMatchObject({ parentPageId: null });
      expect(byTitle('Parent').textContent).toContain('Parent text');
      expect(byTitle('Child').parentPageId).toBe(byTitle('Parent').id);
    },
  );

  it('links the parent and its subpage to each other', async () => {
    const { backlinks, byTitle } = await importArchive(
      htmlExport,
      FileImportSource.Notion,
    );
    const parent = byTitle('Parent');
    const child = byTitle('Child');

    expect(mentionedPageIds(parent.content)).toEqual([child.id]);
    expect(mentionedPageIds(child.content)).toEqual([parent.id]);
    expect(backlinks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sourcePageId: parent.id,
          targetPageId: child.id,
        }),
        expect.objectContaining({
          sourcePageId: child.id,
          targetPageId: parent.id,
        }),
      ]),
    );
  });

  it('imports a Markdown export the same way', async () => {
    const { pages, byTitle } = await importArchive(
      markdownExport,
      FileImportSource.Notion,
    );
    const parent = byTitle('Workshop Plan');
    const child = byTitle('Breakout Rooms');

    expect(pages).toHaveLength(2);
    expect(parent.textContent).toContain('Agenda for the day.');
    expect(child.parentPageId).toBe(parent.id);
    expect(mentionedPageIds(parent.content)).toEqual([child.id]);
    expect(mentionedPageIds(child.content)).toEqual([parent.id]);
  });
});

describe('processing an uploaded archive', () => {
  const REFETCH = [
    'space',
    { operation: 'refetchRootTreeNodeEvent', spaceId: 'space' },
  ];

  async function processUpload(savePages: () => Promise<void>) {
    const steps: unknown[] = [];
    const archive = await new JSZip()
      .file('Notes.md', '# Notes')
      .generateAsync({ type: 'nodebuffer' });
    const db = {
      selectFrom: () => ({
        selectAll: () => ({
          where: () => ({
            executeTakeFirst: async () => ({
              source: FileImportSource.Generic,
              spaceId: 'space',
            }),
          }),
        }),
      }),
      updateTable: () => ({
        set: ({ status }) => ({
          where: () => ({ execute: async () => steps.push(status) }),
        }),
      }),
    };
    const service = new FileImportTaskService(
      {
        readStream: async () => Readable.from(archive),
        delete: async () => undefined,
      } as any,
      null,
      null,
      null,
      db as any,
      null,
      null,
      null,
      null,
      null,
      { emitToSpace: (...args: unknown[]) => steps.push(args) } as any,
    );
    jest.spyOn(service, 'processGenericImport').mockImplementation(savePages);

    await service.processZIpImport('file-task').catch(() => undefined);
    return steps;
  }

  it('has open tabs reload the page list once the pages are saved', async () => {
    expect(await processUpload(async () => undefined)).toEqual([
      FileTaskStatus.Success,
      REFETCH,
    ]);
  });

  it('tells open tabs nothing when the import fails', async () => {
    const steps = await processUpload(async () => {
      throw new Error('Import failed');
    });

    expect(steps).toEqual([]);
  });
});
