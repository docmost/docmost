import { Editor, type JSONContent } from '@tiptap/core';
import { StarterKit } from '@tiptap/starter-kit';
import { PageHistoryService } from './page-history.service';

describe('PageHistoryService.findById', () => {
  it('clears the previous body when switching to a title-only version', async () => {
    const content = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Body' }] }],
    };
    const findById = jest.fn()
      .mockResolvedValueOnce({ id: 'newer', content })
      .mockResolvedValueOnce({ id: 'older', title: 'Title', content: null });
    const service = new PageHistoryService({ findById } as any);
    const newer = await service.findById('newer');
    const older = await service.findById('older');
    const editor = new Editor({
      extensions: [StarterKit],
      content: newer.content as JSONContent,
    });
    try {
      expect(editor.getText()).toBe('Body');
      expect(older).toEqual({
        id: 'older',
        title: 'Title',
        content: { type: 'doc', content: [{ type: 'paragraph' }] },
      });
      editor.commands.setContent(older.content as JSONContent);
      expect(editor.getText()).toBe('');
      editor.state.doc.check();
    } finally {
      editor.destroy();
    }
  });

  it('keeps missing versions absent', async () => {
    const service = new PageHistoryService({ findById: jest.fn() } as any);
    await expect(service.findById('missing')).resolves.toBeUndefined();
  });
});
