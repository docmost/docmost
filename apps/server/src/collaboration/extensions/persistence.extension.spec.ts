import {
  type beforeHandleAwarenessPayload,
  type Connection,
  Document,
  Hocuspocus,
  type onChangePayload,
  type onLoadDocumentPayload,
  type onStoreDocumentPayload,
} from '@hocuspocus/server';
import { TiptapTransformer } from '@hocuspocus/transformer';
import * as pageContent from '../yjs-page-content';
import { Logger } from '@nestjs/common';
import * as Y from 'yjs';
import { PersistenceExtension } from './persistence.extension';
import { tiptapExtensions } from '../collaboration.util';
import { QueueJob } from '../../integrations/queue/constants';
import { CollabHistoryService } from '../services/collab-history.service';
import type { PageEditSource } from '../page-edit-source';

const textDoc = (text: string, marks?: object[]) => ({
  type: 'doc',
  content: [
    {
      type: 'paragraph',
      content: [{ type: 'text', text, ...(marks && { marks }) }],
    },
  ],
});

describe('PersistenceExtension.onStoreDocument', () => {
  const updatedAt = new Date('2026-01-01T00:00:00.000Z');
  let pageRepo: any;
  let historyQueue: any;
  let extension: PersistenceExtension;

  beforeEach(() => {
    pageRepo = {
      findById: jest.fn().mockResolvedValue({
        id: 'page-1',
        slugId: 'slug-1',
        spaceId: 'space-1',
        workspaceId: 'ws-1',
        creatorId: 'creator-1',
        contributorIds: [],
        content: textDoc('hello'),
        createdAt: new Date(0),
        updatedAt,
      }),
      updatePage: jest.fn().mockResolvedValue(undefined),
    };
    const db: any = {
      transaction: () => ({ execute: (callback: any) => callback({}) }),
    };
    const queue = () => ({ add: jest.fn().mockResolvedValue(undefined) });
    historyQueue = queue();
    const collabHistory = new CollabHistoryService(
      historyQueue,
      { getPageHistoryInterval: () => 5 * 60_000 } as any,
      pageRepo,
    );
    extension = new PersistenceExtension(
      pageRepo,
      db,
      queue() as any,
      queue() as any,
      collabHistory,
      {
        syncPageTransclusions: jest.fn().mockResolvedValue(undefined),
        syncPageReferences: jest.fn().mockResolvedValue(undefined),
      } as any,
      {
        invalidateForEdit: jest.fn().mockResolvedValue(null),
        notifyInvalidated: jest.fn().mockResolvedValue(undefined),
      } as any,
    );
  });

  async function store(content: object) {
    const document: any = TiptapTransformer.toYdoc(
      content,
      'default',
      tiptapExtensions,
    );
    document.broadcastStateless = jest.fn();
    const context = { user: { id: 'user-1', name: 'User' } };
    await extension.onChange({
      documentName: 'page.page-1',
      context,
    } as any);
    await extension.onStoreDocument({
      documentName: 'page.page-1',
      document,
      lastContext: context,
    } as any);
    return document;
  }

  it('takes AI Chat and MCP attribution only from server connections', async () => {
    const change = (
      id: string,
      editSource: PageEditSource,
      connection?: Connection,
    ) =>
      extension.onChange({
        documentName: 'page.page-1',
        context: { user: { id }, editSource },
        connection,
      } as onChangePayload);

    const browser = {} as Connection;
    await change('alice', { source: 'docmost_ai' }, browser);
    await change('alice', { source: 'mcp', client: 'claude' }, browser);
    await change('user-1', { source: 'docmost_ai' });
    await change('user-1', { source: 'mcp', client: 'claude' });
    await store(textDoc('combined edits'));

    expect(pageRepo.updatePage.mock.calls[0][0].pendingHistoryAttributions).toEqual([
      { userId: 'alice', source: 'editor' },
      { userId: 'user-1', source: 'docmost_ai' },
      { userId: 'user-1', source: 'mcp', client: 'claude' },
      { userId: 'user-1', source: 'editor' },
    ]);
  });

  it('saves a comment without counting it as an edit', async () => {
    const document = await store(
      textDoc('hello', [
        { type: 'comment', attrs: { commentId: 'comment-1', resolved: false } },
      ]),
    );

    const update = pageRepo.updatePage.mock.calls[0][0];
    expect(update.content).toEqual(
      TiptapTransformer.fromYdoc(document, 'default'),
    );
    expect(update.updatedAt).toBe(updatedAt);
    expect(update).not.toHaveProperty('lastUpdatedById');
    expect(update).not.toHaveProperty('contributorIds');
    expect(update).not.toHaveProperty('pendingHistoryAttributions');
    expect(document.broadcastStateless).not.toHaveBeenCalled();
    expect(historyQueue.add).not.toHaveBeenCalled();
  });

  it('credits a visible change to the editor', async () => {
    const document = await store(textDoc('hello world'));

    const update = pageRepo.updatePage.mock.calls[0][0];
    expect(update).not.toHaveProperty('updatedAt');
    expect(update.lastUpdatedById).toBe('user-1');
    expect(update.contributorIds).toEqual(['user-1', 'creator-1']);
    expect(update.pendingHistoryAttributions).toEqual([
      { userId: 'user-1', source: 'editor' },
    ]);
    expect(document.broadcastStateless).toHaveBeenCalledTimes(1);
    expect(historyQueue.add).toHaveBeenCalledWith(
      QueueJob.PAGE_HISTORY,
      { pageId: 'page-1' },
      {
        delay: 5 * 60_000,
        deduplication: { id: 'page-1', keepLastIfActive: true },
      },
    );
  });
});

const documentName = 'page.test-page';
const previousContent = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Published' }] }],
};

function setup() {
  const page = {
    id: 'test-page',
    spaceId: 'space',
    workspaceId: 'workspace',
    creatorId: 'creator',
    createdAt: new Date(),
    content: previousContent,
    textContent: 'Published',
    ydoc: null as Buffer | null,
  };
  const repo = {
    findById: jest.fn(async () => ({ ...page })),
    saveYdocState: jest.fn(async (_id: string, state: Buffer) => {
      page.ydoc = state;
    }),
    updatePage: jest.fn(async (values) => {
      Object.assign(page, values);
    }),
  };
  const db = { transaction: () => ({ execute: (fn) => fn({}) }) };
  const queue = { add: jest.fn() };
  const history = { enqueuePageHistory: jest.fn() };
  const transclusion = {
    syncPageTransclusions: jest.fn(),
    syncPageReferences: jest.fn(),
  };
  const extension = new PersistenceExtension(
    repo as any,
    db as any,
    queue as any,
    queue as any,
    history as any,
    transclusion as any,
    {
      invalidateForEdit: jest.fn(async () => null),
      notifyInvalidated: jest.fn(),
    } as any,
  );
  return { extension, page, repo, queue, history, transclusion };
}

function failConversion() {
  return jest.spyOn(pageContent, 'readPageYDoc').mockImplementation(() => {
    throw new Error('Editor conversion failed');
  });
}

describe('PersistenceExtension document storage', () => {
  let doc: Document;
  let text: Y.XmlText;
  let payload: onStoreDocumentPayload;

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
    doc = new Document(documentName);
    const paragraph = new Y.XmlElement('paragraph');
    text = new Y.XmlText();
    doc.getXmlFragment('default').insert(0, [paragraph]);
    paragraph.insert(0, [text]);
    text.insert(0, 'Latest edit');
    payload = {
      document: doc,
      documentName,
      instance: new Hocuspocus(),
      lastContext: { user: { id: 'editor' } },
    } as onStoreDocumentPayload;
  });

  afterEach(() => {
    doc.destroy();
    jest.restoreAllMocks();
  });

  it.each([
    { change: 'comment' },
    { change: 'comment and typing', typed: true },
    { change: 'missing ID', assignId: true },
    { change: 'trailing paragraph', trailing: true },
    { change: 'trailing paragraph with defaults', trailing: true, defaults: true },
  ])(
    'credits only visible edits when typing shares a save with $change',
    async ({ typed, assignId, trailing, defaults }) => {
      const { extension, repo } = setup();
      const server = new Hocuspocus({ debounce: 10_000, extensions: [extension] });
      const room = await server.openDirectConnection(documentName);
      const document = room.document!;
      const editor = { context: { user: { id: 'alice' } } } as Connection;
      const commenter = { context: { user: { id: 'bob' } } } as Connection;
      const client = new Y.Doc();
      Y.applyUpdate(client, Y.encodeStateAsUpdate(document));
      const root = client.getXmlFragment('default');
      const paragraph = root.get(0) as Y.XmlElement;
      const body = paragraph.get(0) as Y.XmlText;
      const send = (connection: Connection) => {
        const update = Y.encodeStateAsUpdate(client, Y.encodeStateVector(document));
        Y.applyUpdate(document, update, { source: 'connection', connection });
      };
      try {
        body.format(0, 4, { comment: { commentId: 'c1', resolved: false } });
        if (typed) body.insert(body.length, ' typed');
        send(commenter);
        body.insert(body.length, ' revision');
        send(editor);
        body.format(0, 4, { comment: { commentId: 'c1', resolved: true } });
        send(commenter);
        if (assignId) {
          paragraph.setAttribute('id', 'block-1');
          send(commenter);
        } else if (trailing) {
          const empty = new Y.XmlElement<any>('paragraph');
          if (defaults) {
            empty.setAttribute('id', 'trailing-id');
            empty.setAttribute('dir', 'auto');
            empty.setAttribute('indent', 0);
          }
          root.insert(root.length, [empty]);
          send(commenter);
        }
      } finally {
        client.destroy();
        await room.disconnect();
      }

      expect(repo.updatePage).toHaveBeenCalledTimes(1);
      const update = repo.updatePage.mock.calls[0][0];
      expect(update.content.content[0].content[0].marks).toEqual([
        { type: 'comment', attrs: { commentId: 'c1', resolved: true } },
      ]);
      const expected = typed ? 'Published typed revision' : 'Published revision';
      expect(update.textContent).toBe(trailing ? expected + '\n\n' : expected);
      if (assignId) expect(update.content.content[0].attrs.id).toBe('block-1');
      expect(update).toMatchObject({
        lastUpdatedById: 'alice',
        contributorIds: typed ? ['bob', 'alice', 'creator'] : ['alice', 'creator'],
        pendingHistoryAttributions: [
          ...(typed ? [{ userId: 'bob', source: 'editor' }] : []),
          { userId: 'alice', source: 'editor' },
        ],
      });
    },
  );

  it('restores the latest Yjs edit while keeping the last good editor content', async () => {
    const { extension, page, queue, history, transclusion } = setup();
    const broadcast = jest.spyOn(doc, 'broadcastStateless');
    const converter = failConversion();
    await extension.onChange({
      documentName,
      context: { user: { id: 'editor' } },
    } as onChangePayload);
    await extension.onStoreDocument(payload);
    expect(page.content).toEqual(previousContent);
    expect(page.textContent).toBe('Published');
    expect(queue.add).not.toHaveBeenCalled();
    expect(history.enqueuePageHistory).not.toHaveBeenCalled();
    expect(transclusion.syncPageTransclusions).not.toHaveBeenCalled();
    expect(broadcast).not.toHaveBeenCalled();

    const empty = new Document(documentName);
    try {
      const restored = await extension.onLoadDocument({
        document: empty,
        documentName,
      } as onLoadDocumentPayload);
      expect(restored.getXmlFragment('default').toString()).toBe(
        '<paragraph>Latest edit</paragraph>',
      );
      restored.destroy();
    } finally {
      empty.destroy();
    }

    converter.mockRestore();
    await extension.onStoreDocument(payload);
    expect(page.textContent).toBe('Latest edit');
    expect(history.enqueuePageHistory).toHaveBeenCalledWith(
      expect.objectContaining({ id: page.id, createdAt: page.createdAt }),
    );
    expect(page).toMatchObject({
      pendingHistoryAttributions: [{ userId: 'editor', source: 'editor' }],
    });
    expect(broadcast).toHaveBeenCalledTimes(1);
  });

  it('saves a repair that converts back to the previously published JSON', async () => {
    const { extension, page, queue } = setup();
    const converter = failConversion();
    await extension.onStoreDocument(payload);
    converter.mockRestore();
    text.delete(0, text.length);
    text.insert(0, 'Published');
    await extension.onStoreDocument(payload);

    expect(page.ydoc).toEqual(Buffer.from(Y.encodeStateAsUpdate(doc)));
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('surfaces a failed snapshot write and can retry it', async () => {
    const { extension, repo, page } = setup();
    const error = new Error('Database unavailable');
    repo.saveYdocState.mockRejectedValueOnce(error);
    failConversion();
    await expect(extension.onStoreDocument(payload)).rejects.toBe(error);
    expect(page.ydoc).toBeNull();
    await extension.onStoreDocument(payload);
    expect(page.ydoc).toEqual(Buffer.from(Y.encodeStateAsUpdate(doc)));
  });

  it.each([
    { kind: 'page', unloadImmediately: true },
    { kind: 'snapshot', unloadImmediately: false },
  ])(
    'keeps the last edit and retries a failed $kind write after the last connection closes',
    async ({ kind, unloadImmediately }) => {
      jest.useFakeTimers();
      jest.spyOn(console, 'error').mockImplementation(() => {});
      const { extension, repo, page } = setup();
      const server = new Hocuspocus({ debounce: 1000, extensions: [extension] });
      try {
        const connection = await server.openDirectConnection(documentName, {
          user: { id: 'editor' },
        });
        await connection.transact((document) => {
          const paragraph = document.getXmlFragment('default').get(0) as Y.XmlElement;
          (paragraph.get(0) as Y.XmlText).insert(0, 'Last edit: ');
        });
        const expected = Buffer.from(Y.encodeStateAsUpdate(connection.document!));
        const error = new Error('Temporary database outage');
        if (kind === 'snapshot') {
          failConversion();
          repo.saveYdocState.mockRejectedValueOnce(error);
        } else {
          repo.updatePage.mockRejectedValueOnce(error);
        }

        await connection.disconnect({ unloadImmediately });
        if (!unloadImmediately) await jest.advanceTimersByTimeAsync(1000);
        expect(page.ydoc).toBeNull();
        expect(server.getDocumentsCount()).toBe(1);

        if (unloadImmediately) {
          await jest.advanceTimersByTimeAsync(1001);
        } else {
          server.flushPendingStores();
          await jest.advanceTimersByTimeAsync(1);
        }
        expect(page.ydoc).toEqual(expected);
        expect(server.getDocumentsCount()).toBe(0);
      } finally {
        for (const document of server.documents.values()) document.destroy();
        jest.useRealTimers();
      }
    },
  );

  it('credits the latest editor when a newer save waits behind a failed write', async () => {
    jest.useFakeTimers();
    jest.spyOn(console, 'error').mockImplementation(() => {});
    const { extension, repo } = setup();
    const server = new Hocuspocus({ debounce: 1000, extensions: [extension] });
    const outage = new Error('Temporary database outage');
    let failFirstWrite: (error: Error) => void;
    repo.updatePage
      .mockImplementationOnce(() => new Promise<void>((_resolve, reject) => {
        failFirstWrite = reject;
      }))
      .mockRejectedValueOnce(outage);
    try {
      for (const id of ['alice', 'bob']) {
        const connection = await server.openDirectConnection(documentName, { user: { id } });
        await connection.transact((document) => {
          const paragraph = document.getXmlFragment('default').get(0) as Y.XmlElement;
          const text = paragraph.get(0) as Y.XmlText;
          text.insert(text.length, ' ' + id);
        });
        await jest.advanceTimersByTimeAsync(1000);
      }
      expect(repo.updatePage).toHaveBeenCalledTimes(1);

      failFirstWrite(outage);
      await jest.advanceTimersByTimeAsync(1001);

      expect(repo.updatePage).toHaveBeenCalledTimes(3);
      expect(repo.updatePage.mock.lastCall[0]).toMatchObject({
        textContent: 'Published alice bob',
        lastUpdatedById: 'bob',
        contributorIds: expect.arrayContaining(['alice', 'bob']),
        pendingHistoryAttributions: expect.arrayContaining([
          { userId: 'alice', source: 'editor' },
          { userId: 'bob', source: 'editor' },
        ]),
      });
    } finally {
      for (const document of server.documents.values()) document.destroy();
      jest.useRealTimers();
    }
  });

  it('reports a database failure when saving a repaired document', async () => {
    const { extension, repo } = setup();
    const converter = failConversion();
    await extension.onStoreDocument(payload);
    converter.mockRestore();
    text.delete(0, text.length);
    text.insert(0, 'Published');
    const error = new Error('Database unavailable');
    repo.saveYdocState.mockRejectedValueOnce(error);
    await expect(extension.onStoreDocument(payload)).rejects.toBe(error);
  });
});

describe('PersistenceExtension awareness', () => {
  it('shows the current user details on the caret', async () => {
    const { extension } = setup();
    const cursor = {
      anchor: { type: null, tname: 'default', item: null, assoc: 0 },
      head: { type: null, tname: 'default', item: null, assoc: 0 },
    };
    const states = new Map<number, Record<string, any>>([
      [1, { user: { name: 'Old name', color: '#305500' }, cursor }],
    ]);

    await extension.beforeHandleAwareness({
      states,
      context: { user: { id: 'user-1', name: 'New name', avatarUrl: 'new.png' } },
    } as beforeHandleAwarenessPayload);

    expect(states.get(1)).toStrictEqual({
      user: { id: 'user-1', name: 'New name', avatarUrl: 'new.png', color: '#305500' },
      cursor,
    });
  });
});
