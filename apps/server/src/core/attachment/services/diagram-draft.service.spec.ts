import { NotFound } from '@aws-sdk/client-s3';
import { StorageOption } from '../../../integrations/storage/interfaces';
import { DiagramDraftService } from './diagram-draft.service';

describe('DiagramDraftService.expire', () => {
  const draft = { id: 'draft-id', draftKey: 'workspace/page/block/user' };
  const path = 'workspace/diagram-drafts/draft-id/draft.svg';

  function setup(driver: StorageOption) {
    const selection = {
      select: () => selection,
      where: () => selection,
      orderBy: () => selection,
      limit: () => selection,
      execute: async () => [draft],
    };
    const deleteRow = jest.fn();
    const db = {
      selectFrom: () => selection,
      deleteFrom: () => ({
        where: (_column: string, _operator: string, id: string) => ({
          execute: () => deleteRow(id),
        }),
      }),
    };
    const storage = {
      getDriverName: () => driver,
      exists: jest.fn().mockResolvedValue(true),
      delete: jest.fn().mockResolvedValue(undefined),
    };
    const service = new DiagramDraftService(db as any, storage as any);
    return { service, storage, deleteRow };
  }

  it('retires an expired draft whose S3 key is already missing', async () => {
    const { service, storage, deleteRow } = setup(StorageOption.S3);
    storage.exists.mockRejectedValue(
      new NotFound({
        $metadata: { httpStatusCode: 404 },
        message: 'Not Found',
      }),
    );

    await service.expire();

    expect(storage.delete).toHaveBeenCalledWith(path);
    expect(deleteRow).toHaveBeenCalledWith(draft.id);
  });

  it('retains an S3 draft after a failed delete and retries it on the next sweep', async () => {
    const { service, storage, deleteRow } = setup(StorageOption.S3);
    storage.delete.mockRejectedValueOnce(new Error('AccessDenied'));

    await service.expire();
    expect(deleteRow).not.toHaveBeenCalled();

    await service.expire();
    expect(storage.delete).toHaveBeenCalledTimes(2);
    expect(deleteRow).toHaveBeenCalledWith(draft.id);
  });

  it.each([StorageOption.LOCAL, StorageOption.AZURE])(
    'retires a missing %s draft after checking storage',
    async (driver) => {
      const { service, storage, deleteRow } = setup(driver);
      storage.exists.mockResolvedValue(false);

      await service.expire();

      expect(storage.exists).toHaveBeenCalledWith(path);
      expect(storage.delete).not.toHaveBeenCalled();
      expect(deleteRow).toHaveBeenCalledWith(draft.id);
    },
  );
});
