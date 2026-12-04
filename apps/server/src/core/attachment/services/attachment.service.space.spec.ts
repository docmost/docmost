import { AttachmentService } from './attachment.service';

const WORKSPACE_ID = 'ws-1';
const ICON_PATH = `${WORKSPACE_ID}/space-logos/icon.png`;

describe('AttachmentService space deletion', () => {
  const storage = { delete: jest.fn() };
  const repo = {
    findBySpaceId: jest.fn(),
    deleteAttachmentById: jest.fn(),
    deleteAttachmentByFilePath: jest.fn(),
  };
  let service: AttachmentService;

  beforeEach(() => {
    for (const fn of [storage.delete, ...Object.values(repo)]) fn.mockReset();
    storage.delete.mockResolvedValue(undefined);
    repo.findBySpaceId.mockResolvedValue([]);
    service = new AttachmentService(
      storage as any,
      repo as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
    );
  });

  it('deletes the icon of a space without attachments', async () => {
    await service.handleDeleteSpaceAttachments({
      id: 'space-1',
      workspaceId: WORKSPACE_ID,
      logo: 'icon.png',
    });

    expect(storage.delete).toHaveBeenCalledWith(ICON_PATH);
    expect(repo.deleteAttachmentByFilePath).toHaveBeenCalledWith(ICON_PATH);
  });

  it('deletes the icon along with the files in its pages', async () => {
    repo.findBySpaceId.mockResolvedValue([
      { id: 'att-1', filePath: `${WORKSPACE_ID}/files/att-1/a.pdf` },
    ]);

    await service.handleDeleteSpaceAttachments({
      id: 'space-1',
      workspaceId: WORKSPACE_ID,
      logo: 'icon.png',
    });

    expect(repo.findBySpaceId).toHaveBeenCalledWith('space-1');
    expect(storage.delete).toHaveBeenCalledWith(
      `${WORKSPACE_ID}/files/att-1/a.pdf`,
    );
    expect(repo.deleteAttachmentById).toHaveBeenCalledWith('att-1');
    expect(storage.delete).toHaveBeenCalledWith(ICON_PATH);
  });

  it('leaves an external icon link alone', async () => {
    await service.handleDeleteSpaceAttachments({
      id: 'space-1',
      workspaceId: WORKSPACE_ID,
      logo: 'https://example.com/icon.png',
    });

    expect(storage.delete).not.toHaveBeenCalled();
    expect(repo.deleteAttachmentByFilePath).not.toHaveBeenCalled();
  });
});
