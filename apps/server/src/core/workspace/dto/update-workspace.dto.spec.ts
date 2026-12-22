import { ValidationPipe } from '@nestjs/common';
import { UpdateWorkspaceDto } from './update-workspace.dto';

const pipe = new ValidationPipe({ transform: true, whitelist: true });

function validateSettings(body: object) {
  return pipe.transform(body, { type: 'body', metatype: UpdateWorkspaceDto });
}

describe('MCP tool selection', () => {
  it('accepts only the supplied tool changes', async () => {
    const mcpToolChanges = { get_page: true, edit_page: false };
    const dto = await validateSettings({ mcpToolChanges, mcpTools: [] });
    expect(dto.mcpToolChanges).toEqual(mcpToolChanges);
    expect(dto).not.toHaveProperty('mcpTools');
  });

  it.each([
    null,
    'get_page',
    [],
    ['get_page'],
    {},
    { get_page: true, unsupported_tool: false },
    { get_page: 'false' },
    { get_page: 1 },
    { get_page: null },
  ])('rejects invalid changes %j', async (mcpToolChanges) => {
    await expect(validateSettings({ mcpToolChanges })).rejects.toMatchObject({
      status: 400,
    });
  });
});

describe('trash retention', () => {
  it('accepts up to 100 years', async () => {
    const dto = await validateSettings({ trashRetentionDays: 36500 });
    expect(dto.trashRetentionDays).toBe(36500);
  });

  it('rejects more than 100 years', async () => {
    await expect(
      validateSettings({ trashRetentionDays: 36501 }),
    ).rejects.toMatchObject({ status: 400 });
  });
});
