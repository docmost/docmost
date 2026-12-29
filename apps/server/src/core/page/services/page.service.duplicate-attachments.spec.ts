import { PageService } from './page.service';

const WORKSPACE_ID = '019a1f00-0000-7000-8000-000000000001';
const SPACE_ID = '019a1f00-0000-7000-8000-000000000002';
const PAGE_ID = '019a1f00-0000-7000-8000-000000000003';
const USER_ID = '019a1f00-0000-7000-8000-000000000005';
const FILE_ID = '019a1f00-0000-7000-8000-0000000000aa';
const IMAGE_ID = '019a1f00-0000-7000-8000-0000000000bb';
const OUTSIDE_PAGE_ID = '019a1f00-0000-7000-8000-000000000004';
const OUTSIDE_ID = '019a1f00-0000-7000-8000-0000000000cc';
const CHILD_PAGE_ID = '019a1f00-0000-7000-8000-000000000007';
const TEMPLATE_ID = '019a1f00-0000-7000-8000-000000000008';
const HTML_BLOCK_ID = '019a1f00-0000-7000-8000-0000000000dd';
const OUTSIDE_HTML_BLOCK_ID = '019a1f00-0000-7000-8000-0000000000ee';
const TEMPLATE_HTML_BLOCK_ID = '019a1f00-0000-7000-8000-0000000000ff';
const MISSING_HTML_BLOCK_ID = '019a1f00-0000-7000-8000-000000000100';

const user = { id: USER_ID, workspaceId: WORKSPACE_ID } as any;

const content = {
  type: 'doc',
  content: [
    {
      type: 'attachment',
      attrs: {
        url: `/api/files/${FILE_ID}/report.pdf`,
        name: 'report.pdf',
        attachmentId: FILE_ID,
      },
    },
    {
      type: 'image',
      attrs: {
        src: `/api/files/${IMAGE_ID}/photo.png`,
        attachmentId: IMAGE_ID,
      },
    },
  ],
};

function makeAttachmentRow(
  id: string,
  fileName: string,
  pageId: string = PAGE_ID,
) {
  return {
    id,
    type: 'file',
    filePath: `${WORKSPACE_ID}/files/${id}/${fileName}`,
    fileName,
    fileSize: 10,
    mimeType: 'application/octet-stream',
    fileExt: '.bin',
    creatorId: USER_ID,
    workspaceId: WORKSPACE_ID,
    pageId,
    spaceId: SPACE_ID,
  };
}

function htmlBlockNode(htmlBlockId: string) {
  return { type: 'htmlBlock', attrs: { htmlBlockId, height: null } };
}

function makeHtmlBlockRow(
  id: string,
  owner: { pageId: string | null; templateId: string | null },
) {
  return {
    id,
    workspaceId: WORKSPACE_ID,
    ...owner,
    content: `<p>source of ${id}</p>`,
    creatorId: '019a1f00-0000-7000-8000-000000000006',
    createdAt: new Date('2026-11-20T10:00:00.000Z'),
  };
}

function makeService(pageContent: any = content, extraRows: any[] = []) {
  const page = {
    id: PAGE_ID,
    slugId: 'pageSlug01',
    title: 'Report',
    content: pageContent,
    coverPhoto: null,
    position: 'a0',
    parentPageId: null,
    spaceId: SPACE_ID,
    workspaceId: WORKSPACE_ID,
  } as any;

  const inserted: any[] = [];
  const workspaceQuery = {
    select: () => workspaceQuery,
    where: () => workspaceQuery,
    executeTakeFirstOrThrow: async () => ({ licenseKey: 'test', plan: null }),
  };
  const trx = {
    selectFrom: (table: string) => table === 'workspaces' ? workspaceQuery : selectQuery,
    insertInto: () => ({
      values: (values: any) => ({
        execute: async () => {
          inserted.push(values);
        },
      }),
    }),
  };
  const selectQuery: any = {
    selectAll: () => selectQuery,
    where: () => selectQuery,
    execute: async () => [
      makeAttachmentRow(FILE_ID, 'report.pdf'),
      makeAttachmentRow(IMAGE_ID, 'photo.png'),
      ...extraRows,
    ],
  };
  const setIsolationLevel = jest.fn(() => ({
    execute: (callback: (t: unknown) => Promise<unknown>) => callback(trx),
  }));
  const db = {
    transaction: () => ({ setIsolationLevel }),
    insertInto: () => ({
      values: () => ({ execute: async () => undefined }),
    }),
  };
  const pageRepo = {
    insertPageCopies: jest.fn(async (copies) => {
      inserted.push(copies);
    }),
    getPageAndDescendants: jest.fn(async () => [page]),
    copyPageProperties: jest.fn(async () => undefined),
    findById: jest.fn(async () => page),
  };
  const pagePermissionRepo = {
    filterAccessiblePageIds: jest.fn(async ({ pageIds }: { pageIds: string[] }) => pageIds),
    copyRestrictions: jest.fn(async () => 0),
  };
  const labelRepo = { copyLabelsToPages: jest.fn(async () => undefined) };
  const transclusionService = {
    insertTransclusionsForPages: jest.fn(async () => undefined),
    insertReferencesForPages: jest.fn(async () => undefined),
  };
  const storageService = { copy: jest.fn(async () => undefined) };
  const eventEmitter = { emit: jest.fn() };
  const htmlBlockRepo = {
    findByIds: jest.fn().mockResolvedValue([]),
    insertMany: jest.fn().mockResolvedValue(undefined),
  };
  const history = { enqueueNewPages: jest.fn() };
  const ws = { emitPageEvent: jest.fn() };

  const service = new PageService(
    pageRepo as any,
    pagePermissionRepo as any,
    {} as any,
    db as any,
    storageService as any,
    {} as any,
    {} as any,
    {} as any,
    eventEmitter as any,
    {} as any,
    {} as any,
    transclusionService as any,
    labelRepo as any,
    ws as any,
    {} as any,
    {} as any,
    {} as any,
    {} as any,
    history as any,
    htmlBlockRepo as any,
    { hasFeature: () => true } as any,
  );
  return {
    service,
    page,
    inserted,
    storageService,
    pageRepo,
    pagePermissionRepo,
    htmlBlockRepo,
    history,
    ws,
    trx,
    setIsolationLevel,
  };
}

describe('PageService.duplicatePage', () => {
  it('copies the metadata of the permitted pages in the transaction creating the copies', async () => {
    const { service, page, inserted, pageRepo, pagePermissionRepo, trx, setIsolationLevel } = makeService();
    const privateChild = { ...page, id: OUTSIDE_PAGE_ID, parentPageId: page.id };
    const grandchild = {
      ...page, id: '019a1f00-0000-7000-8000-000000000007', parentPageId: privateChild.id,
    };
    pageRepo.getPageAndDescendants.mockResolvedValueOnce([page, privateChild, grandchild]);
    pagePermissionRepo.filterAccessiblePageIds.mockResolvedValueOnce([page.id, grandchild.id]);

    await service.duplicatePage(page, undefined, user);

    expect(setIsolationLevel).toHaveBeenCalledWith('repeatable read');
    expect(pagePermissionRepo.filterAccessiblePageIds).toHaveBeenCalledWith(
      expect.objectContaining({ userId: user.id, trx }),
    );
    expect(inserted[0]).toHaveLength(1);
    expect(pageRepo.copyPageProperties).toHaveBeenCalledWith(
      new Map([[page.id, inserted[0][0].id]]), SPACE_ID, user, trx,
    );
  });

  it('records the source of a copied page without inheriting prior edits', async () => {
    const { service, page, inserted, history, pageRepo, trx } = makeService();
    page.pendingHistoryAttributions = [{ userId: 'prior', source: 'editor' }];
    await service.duplicatePage(page, undefined, user, { source: 'mcp' });

    const [copy] = inserted[0];
    expect(copy).not.toHaveProperty('pendingHistoryAttributions');
    expect(pageRepo.insertPageCopies).toHaveBeenCalledWith(
      [copy],
      { source: 'mcp', userId: USER_ID },
      trx,
    );
    expect(history.enqueueNewPages).toHaveBeenCalledWith([copy.id]);
  });

  it('adds only copies made by a tool to open page trees', async () => {
    const { service, page, inserted, pageRepo, ws } = makeService();
    const child = { ...page, id: CHILD_PAGE_ID, parentPageId: page.id };
    pageRepo.getPageAndDescendants.mockResolvedValue([page, child]);
    pageRepo.findById.mockImplementation(async (id?: string) =>
      inserted[0].find((copy) => copy.id === id),
    );

    await service.duplicatePage(page, undefined, user);
    expect(ws.emitPageEvent).not.toHaveBeenCalled();

    inserted.length = 0;
    await service.duplicatePage(page, undefined, user, { source: 'mcp' });

    const [copy] = inserted[0];
    expect(ws.emitPageEvent.mock.calls).toEqual([
      [
        SPACE_ID,
        copy.id,
        {
          operation: 'addTreeNode',
          spaceId: SPACE_ID,
          payload: {
            parentId: null,
            data: expect.objectContaining({
              id: copy.id,
              name: copy.title,
              position: copy.position,
              hasChildren: true,
            }),
          },
        },
      ],
    ]);
  });

  it('points file and image nodes at the copied attachments', async () => {
    const { service, page, inserted } = makeService();

    await service.duplicatePage(page, undefined, user);

    const [copy] = inserted[0];
    const [file, image] = copy.content.content;

    expect(file.attrs.attachmentId).not.toBe(FILE_ID);
    expect(file.attrs.url).toBe(
      `/api/files/${file.attrs.attachmentId}/report.pdf`,
    );
    expect(image.attrs.attachmentId).not.toBe(IMAGE_ID);
    expect(image.attrs.src).toBe(
      `/api/files/${image.attrs.attachmentId}/photo.png`,
    );
  });

  it('records the duplicating user as creator of the copied files', async () => {
    const { service, page, trx } = makeService();
    const otherUser = '019a1f00-0000-7000-8000-000000000006';
    const rows = [
      makeAttachmentRow(FILE_ID, 'report.pdf'),
      makeAttachmentRow(IMAGE_ID, 'photo.png'),
    ].map((row) => ({ ...row, creatorId: otherUser }));
    const selectQuery: any = {
      selectAll: () => selectQuery,
      where: () => selectQuery,
      execute: async () => rows,
    };
    const selectFrom = trx.selectFrom;
    trx.selectFrom = (table) => table === 'attachments' ? selectQuery : selectFrom(table);
    const attachmentInserts: any[] = [];
    (service as any).db.insertInto = () => ({
      values: (values: any) => ({
        execute: async () => {
          attachmentInserts.push(values);
        },
      }),
    });

    await service.duplicatePage(page, undefined, user);

    expect(attachmentInserts).toHaveLength(2);
    expect(attachmentInserts.map((row) => row.creatorId)).toEqual([
      USER_ID,
      USER_ID,
    ]);
  });

  it('leaves links to files owned outside the copied pages untouched', async () => {
    const outsideContent = {
      type: 'doc',
      content: [
        {
          type: 'attachment',
          attrs: {
            url: `/api/files/${OUTSIDE_ID}/shared.pdf`,
            name: 'shared.pdf',
            attachmentId: OUTSIDE_ID,
          },
        },
        {
          type: 'image',
          attrs: {
            src: `/api/files/${OUTSIDE_ID}/shared.png`,
            attachmentId: OUTSIDE_ID,
          },
        },
      ],
    };
    const { service, page, inserted, storageService } = makeService(
      outsideContent,
      [makeAttachmentRow(OUTSIDE_ID, 'shared.pdf', OUTSIDE_PAGE_ID)],
    );
    const attachmentInserts: any[] = [];
    (service as any).db.insertInto = () => ({
      values: (values: any) => ({
        execute: async () => {
          attachmentInserts.push(values);
        },
      }),
    });

    await service.duplicatePage(page, undefined, user);

    const [copy] = inserted[0];
    const [file, image] = copy.content.content;
    expect(file.attrs.attachmentId).toBe(OUTSIDE_ID);
    expect(file.attrs.url).toBe(`/api/files/${OUTSIDE_ID}/shared.pdf`);
    expect(image.attrs.attachmentId).toBe(OUTSIDE_ID);
    expect(image.attrs.src).toBe(`/api/files/${OUTSIDE_ID}/shared.png`);
    expect(storageService.copy).not.toHaveBeenCalled();
    expect(attachmentInserts).toHaveLength(0);
  });
});

describe('PageService.duplicatePage html blocks', () => {
  it('copies only the html blocks owned by the copied pages, once per block', async () => {
    const { service, page, inserted, htmlBlockRepo, trx } = makeService({
      type: 'doc',
      content: [
        htmlBlockNode(HTML_BLOCK_ID),
        htmlBlockNode(HTML_BLOCK_ID),
        htmlBlockNode(OUTSIDE_HTML_BLOCK_ID),
        htmlBlockNode(TEMPLATE_HTML_BLOCK_ID),
        htmlBlockNode(MISSING_HTML_BLOCK_ID),
      ],
    });
    htmlBlockRepo.findByIds.mockResolvedValue([
      makeHtmlBlockRow(HTML_BLOCK_ID, { pageId: PAGE_ID, templateId: null }),
      makeHtmlBlockRow(OUTSIDE_HTML_BLOCK_ID, {
        pageId: OUTSIDE_PAGE_ID,
        templateId: null,
      }),
      makeHtmlBlockRow(TEMPLATE_HTML_BLOCK_ID, {
        pageId: null,
        templateId: TEMPLATE_ID,
      }),
    ]);

    await service.duplicatePage(page, undefined, user);

    const [copy] = inserted[0];
    const [owned, ownedAgain, outside, templateOwned, missing] =
      copy.content.content.map((node: any) => node.attrs.htmlBlockId);
    expect(owned).not.toBe(HTML_BLOCK_ID);
    expect(ownedAgain).toBe(owned);
    expect([outside, templateOwned, missing]).toEqual([
      OUTSIDE_HTML_BLOCK_ID,
      TEMPLATE_HTML_BLOCK_ID,
      MISSING_HTML_BLOCK_ID,
    ]);

    expect(htmlBlockRepo.findByIds).toHaveBeenCalledWith(
      [
        HTML_BLOCK_ID,
        OUTSIDE_HTML_BLOCK_ID,
        TEMPLATE_HTML_BLOCK_ID,
        MISSING_HTML_BLOCK_ID,
      ],
      WORKSPACE_ID,
      trx,
    );
    expect(htmlBlockRepo.insertMany).toHaveBeenCalledTimes(1);
    const [rows, usedTrx] = htmlBlockRepo.insertMany.mock.calls[0];
    expect(usedTrx).toBe(trx);
    expect(rows).toEqual([
      {
        id: owned,
        workspaceId: WORKSPACE_ID,
        pageId: copy.id,
        content: `<p>source of ${HTML_BLOCK_ID}</p>`,
        creatorId: USER_ID,
      },
    ]);
  });

  it('copies a block the root shares with its child once, owned by the root copy', async () => {
    const { service, page, inserted, htmlBlockRepo, pageRepo } = makeService({
      type: 'doc',
      content: [htmlBlockNode(HTML_BLOCK_ID)],
    });
    const child = {
      ...page,
      id: CHILD_PAGE_ID,
      slugId: 'childSlug01',
      title: 'Appendix',
      parentPageId: PAGE_ID,
      content: { type: 'doc', content: [htmlBlockNode(HTML_BLOCK_ID)] },
    };
    pageRepo.getPageAndDescendants.mockResolvedValueOnce([page, child]);
    htmlBlockRepo.findByIds.mockResolvedValue([
      makeHtmlBlockRow(HTML_BLOCK_ID, { pageId: PAGE_ID, templateId: null }),
    ]);

    await service.duplicatePage(page, undefined, user);

    const [rootCopy, childCopy] = inserted[0];
    const copiedId = rootCopy.content.content[0].attrs.htmlBlockId;
    expect(copiedId).not.toBe(HTML_BLOCK_ID);
    expect(childCopy.content.content[0].attrs.htmlBlockId).toBe(copiedId);
    expect(htmlBlockRepo.insertMany).toHaveBeenCalledTimes(1);
    const [rows] = htmlBlockRepo.insertMany.mock.calls[0];
    expect(rows).toEqual([
      expect.objectContaining({ id: copiedId, pageId: rootCopy.id }),
    ]);
  });
});
