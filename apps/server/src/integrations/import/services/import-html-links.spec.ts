import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as JSZip from 'jszip';
import { v7 } from 'uuid';
import type { FileTask } from '@docmost/db/types/entity.types';
import { ImportAttachmentService } from './import-attachment.service';
import { ImportService } from './import.service';
import { formatImportHtml } from '../utils/import-formatter';
import { ExportFormat } from '../../export/dto/export-dto';
import { ExportService } from '../../export/export.service';
import { updateAttachmentUrlsToLocalPaths } from '../../export/utils';
import { extractZip } from '../utils/file.utils';
import { buildAttachmentCandidates } from '../utils/import.utils';

jest.mock('p-limit', () => ({
  __esModule: true,
  default: () => (task: () => Promise<void>) => task(),
}));
jest.mock('@sindresorhus/slugify', () => ({
  __esModule: true,
  default: (title: string) => title.toLowerCase(),
}));

describe('HTML provider links', () => {
  const url = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

  it('embeds a URL on its own line and preserves ordinary links within prose', async () => {
    const doc = await ImportService.prototype.processHTML(
      `<p><a href="${url}">${url}</a></p>` +
        `<p>Watch <strong><a href="${url}">${url}</a></strong> first.</p>` +
        `<p><a href="${url}">Watch the guide</a></p>`,
    );
    expect(doc.content.filter((node) => node.type === 'embed')).toHaveLength(1);
    const sentences = doc.content.filter(
      (node) => node.type === 'paragraph' && node.content,
    );
    expect(sentences[0].content.map((node) => node.text).join('')).toBe(
      `Watch ${url} first.`,
    );
    expect(sentences[0].content[1].marks).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: 'link',
          attrs: expect.objectContaining({ href: url }),
        }),
        { type: 'bold' },
      ]),
    );
    expect(sentences[1].content).toMatchObject([
      { text: 'Watch the guide', marks: [{ type: 'link' }] },
    ]);
  });
});

it('keeps the names of draw.io diagrams from Confluence', async () => {
  const files = [
    { href: 'files/1', fileName: 'Network #1.drawio' },
    { href: 'files/2', fileName: 'Deployment plan' },
  ];
  const values = jest.fn(() => ({ execute: async () => {} }));
  const service = new ImportAttachmentService(
    { uploadStream: async () => {} } as any,
    { insertInto: () => ({ values }) } as any,
    null,
  );
  jest
    .spyOn(service as any, 'createDrawioSvg')
    .mockResolvedValue(Buffer.from('<svg/>'));
  const html = await service.processAttachments({
    html: '<p><a href="files/1">Network</a></p>',
    pageRelativePath: 'page.html',
    extractDir: '/archive',
    pageId: 'page',
    fileTask: {
      workspaceId: 'workspace',
      spaceId: 'space',
      creatorId: 'user',
    } as FileTask,
    attachmentCandidates: new Map(
      files.map(({ href }) => [href, join('/archive', href)]),
    ),
    pageAttachments: files.map((file) => ({
      ...file,
      mimeType: 'application/vnd.jgraph.mxfile',
    })),
    isConfluenceImport: true,
  });
  for (const fileName of [
    'Network #1.drawio.svg',
    'Deployment plan.drawio.svg',
  ]) {
    expect(values).toHaveBeenCalledWith(
      expect.objectContaining({ fileName, diagramType: 'drawio' }),
    );
    expect(html).toContain(`data-title="${fileName}"`);
    expect(html).toContain(encodeURIComponent(fileName));
  }
});

it(
  'imports each archive SVG once per format when attachments and diagrams share it',
  async () => {
    const fileName = 'diagram.drawio.svg';
    const drawing = `drawing/${fileName}`;
    const regular = `regular/${fileName}`;
    const service = new ImportAttachmentService(null, null, null);
    const upload = jest
      .spyOn(service as any, 'uploadWithRetry')
      .mockResolvedValue(undefined);

    const html = await service.processAttachments({
      html:
        `<div data-type="attachment" data-attachment-url="${drawing}"></div>` +
        `<div data-type="attachment" data-attachment-url="${regular}"></div>` +
        `<div data-type="drawio" data-src="${drawing}"></div>`.repeat(2) +
        `<div data-type="excalidraw" data-src="${drawing}"></div>`,
      pageRelativePath: 'page.html',
      extractDir: '/archive',
      pageId: 'page',
      fileTask: {
        workspaceId: 'workspace',
        spaceId: 'space',
        creatorId: 'user',
      } as FileTask,
      attachmentCandidates: new Map(
        [drawing, regular].map((path) => [path, join('/archive', path)]),
      ),
    });

    const doc = await ImportService.prototype.processHTML(html);
    const ids = doc.content.map((node) => node.attrs.attachmentId);
    const [attachment, separateAttachment, drawio, repeatedDrawio, excalidraw] =
      ids;
    expect(repeatedDrawio).toBe(drawio);
    expect(new Set(ids).size).toBe(4);
    expect(upload).toHaveBeenCalledTimes(4);
    for (const [attachmentId, relPath, diagramType] of [
      [attachment, drawing, null],
      [separateAttachment, regular, null],
      [drawio, drawing, 'drawio'],
      [excalidraw, drawing, 'excalidraw'],
    ]) {
      expect(upload).toHaveBeenCalledWith(
        expect.objectContaining({
          attachmentId,
          abs: join('/archive', relPath),
          diagramType,
        }),
      );
    }
  },
);

it.each(['drawio', 'excalidraw'])(
  'restores a custom %s SVG from native archive HTML',
  async (type) => {
    const fileName = 'Architecture 100% café.SVG';
    const encodedFileName = encodeURIComponent(fileName);
    const drawingId = v7();
    const regularId = v7();
    const previewId = v7();
    const pageDir = 'Parent page';
    const pageRelativePath = `${pageDir}/page.html`;
    const drawing = `files/${drawingId}/${fileName}`;
    const regular = `files/${regularId}/${fileName}`;
    const nonSvg = `files/${previewId}/preview.png`;
    const doc = {
      type: 'doc',
      content: [
        {
          type,
          attrs: {
            src: `/api/files/${drawingId}/old-name.svg?t=1`,
            title: 'old-name.svg',
            attachmentId: drawingId,
          },
        },
        {
          type: 'image',
          attrs: {
            src: `/api/files/${regularId}/${encodedFileName}`,
            width: 120,
            attachmentId: regularId,
          },
        },
        {
          type,
          attrs: { src: `/api/${nonSvg}`, attachmentId: previewId },
        },
      ],
    };
    const allowed = new Map(
      [
        [drawingId, fileName],
        [regularId, fileName],
        [previewId, 'preview.png'],
      ].map(([id, fileName]) => [id, { id, fileName, filePath: id }]),
    );
    const html = await ExportService.prototype.exportPage(ExportFormat.HTML, {
      title: 'Archive page',
      content: updateAttachmentUrlsToLocalPaths(doc, allowed),
    } as any);
    const zip = new JSZip();
    zip.file(pageRelativePath, html);
    await ExportService.prototype.zipAttachments.call(
      { storageService: { read: async () => Buffer.from('attachment') } },
      doc,
      zip.folder(pageDir),
      allowed,
    );

    const importer = new ImportAttachmentService(null, null, null);
    const upload = jest
      .spyOn(importer as any, 'uploadWithRetry')
      .mockResolvedValue(undefined);
    const tempDir = await mkdtemp(join(tmpdir(), 'docmost-diagram-archive-'));
    const archiveDir = join(tempDir, 'extracted');
    let restoredHtml: string;
    try {
      const archivePath = join(tempDir, 'archive.zip');
      await writeFile(
        archivePath,
        await zip.generateAsync({ type: 'nodebuffer' }),
      );
      await extractZip(archivePath, archiveDir);
      restoredHtml = await importer.processAttachments({
        html: await readFile(join(archiveDir, pageRelativePath), 'utf8'),
        pageRelativePath,
        extractDir: archiveDir,
        pageId: 'page',
        fileTask: {
          workspaceId: 'workspace',
          spaceId: 'space',
          creatorId: 'user',
        } as FileTask,
        attachmentCandidates: await buildAttachmentCandidates(archiveDir),
      });
    } finally {
      await rm(tempDir, { recursive: true, force: true });
    }

    expect(upload).toHaveBeenCalledTimes(3);
    const restoredDiagram = upload.mock.calls
      .map(
        ([attachment]) => attachment as { abs: string; attachmentId: string },
      )
      .find(({ abs }) => abs === join(archiveDir, pageDir, drawing));
    expect(restoredDiagram).toMatchObject({
      diagramType: type,
      fileNameWithExt: fileName,
      ext: '.svg',
    });
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        abs: join(archiveDir, pageDir, regular),
        fileNameWithExt: 'Architecture_100%_café.svg',
        diagramType: null,
      }),
    );
    expect(upload).toHaveBeenCalledWith(
      expect.objectContaining({
        abs: join(archiveDir, pageDir, nonSvg),
        diagramType: null,
      }),
    );
    const restoredDoc = await ImportService.prototype.processHTML(restoredHtml);
    expect(restoredDoc.content).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type,
          attrs: expect.objectContaining({
            src: `/api/files/${restoredDiagram.attachmentId}/${encodedFileName}`,
            title: fileName,
          }),
        }),
      ]),
    );
  },
);

it('preserves a link destination in the first heading of imported HTML', async () => {
  const doc = await ImportService.prototype.processHTML(
    '<h1>Guide<span data-type="section-anchor" data-id="intro"></span></h1>' +
      '<p><a href="#intro">Back to the start</a></p>',
  );
  const { prosemirrorJson } =
    ImportService.prototype.extractTitleAndRemoveHeading(doc);
  expect(prosemirrorJson.content).toMatchObject([
    {
      type: 'heading',
      content: [
        { text: 'Guide' },
        { type: 'sectionAnchor', attrs: { id: 'intro' } },
      ],
    },
    {
      type: 'paragraph',
      content: [{ marks: [{ type: 'link', attrs: { href: '#intro' } }] }],
    },
  ]);
});

describe('linked images in HTML archives', () => {
  let extractDir: string;
  const fileTask = {
    workspaceId: 'workspace',
    spaceId: 'space',
    creatorId: 'user',
  } as FileTask;
  const pages = new Map([
    ['guide.html', { id: 'target', slugId: 'slug', title: 'Guide' }],
  ]);

  beforeAll(async () => {
    extractDir = await mkdtemp(join(tmpdir(), 'docmost-linked-image-'));
    await writeFile(join(extractDir, 'tile.png'), 'image fixture');
    await writeFile(join(extractDir, 'manual.pdf'), 'linked file');
  });

  afterAll(() => rm(extractDir, { recursive: true, force: true }));

  async function importArchiveHtml(html: string) {
    const result = await formatImportHtml({
      html,
      currentFilePath: 'home.html',
      filePathToPageMetaMap: pages,
      creatorId: 'user',
      sourcePageId: 'home',
      workspaceId: 'workspace',
    });
    const service = new ImportAttachmentService(null, null, null);
    jest.spyOn(service as any, 'uploadWithRetry').mockResolvedValue(undefined);
    const withFiles = await service.processAttachments({
      html: result.html,
      pageRelativePath: 'home.html',
      extractDir,
      pageId: 'home',
      fileTask,
      attachmentCandidates: new Map(
        ['tile.png', 'manual.pdf'].map((name) => [
          name,
          join(extractDir, name),
        ]),
      ),
    });
    return ImportService.prototype.processHTML(withFiles);
  }

  it('keeps a local image linked to a page and preserves the surrounding words', async () => {
    const doc = await importArchiveHtml(
      '<p>Before <a href="guide.html"><img src="tile.png" alt="Read" width="40"></a> after.</p>',
    );
    expect(doc.content).toMatchObject([
      { type: 'paragraph', content: [{ text: 'Before' }] },
      {
        type: 'image',
        attrs: {
          src: expect.stringMatching(/^\/api\/files\//),
          href: '/p/guide-slug',
          alt: 'Read',
        },
      },
      { type: 'paragraph', content: [{ text: ' after.' }] },
    ]);
  });

  it('keeps both the image and its linked caption when the caption matches the target page title', async () => {
    const doc = await importArchiveHtml(
      '<a href="guide.html"><img src="tile.png" width="40">Guide</a>',
    );
    expect(doc.content).toMatchObject([
      { type: 'image', attrs: { href: '/p/guide-slug' } },
      {
        type: 'paragraph',
        content: [
          {
            text: 'Guide',
            marks: [{ type: 'link', attrs: { href: '/p/guide-slug' } }],
          },
        ],
      },
    ]);
  });

  it.each([
    ['https://docs.example/guide', 'https://docs.example/guide'],
    ['manual.pdf', expect.stringMatching(/^\/api\/files\/.+\/manual\.pdf$/)],
  ])('preserves an image linked to %s', async (source, target) => {
    const doc = await importArchiveHtml(
      `<p><a href="${source}"><img src="tile.png" width="40"></a></p>`,
    );
    expect(doc.content).toMatchObject([
      {
        type: 'image',
        attrs: { src: expect.stringMatching(/^\/api\/files\//), href: target },
      },
    ]);
  });
});
