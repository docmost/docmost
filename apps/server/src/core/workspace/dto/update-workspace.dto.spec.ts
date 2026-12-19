import { ValidationPipe } from '@nestjs/common';
import { UpdateWorkspaceDto } from './update-workspace.dto';

const pipe = new ValidationPipe({ transform: true, whitelist: true });

function validateSettings(body: object) {
  return pipe.transform(body, { type: 'body', metatype: UpdateWorkspaceDto });
}

describe('MCP tool selection', () => {
  it('accepts known tools, including an explicit empty list', async () => {
    for (const mcpTools of [['get_page', 'edit_page'], []]) {
      await expect(validateSettings({ mcpTools })).resolves.toMatchObject({
        mcpTools,
      });
    }
  });

  it.each([
    { mcpTools: null },
    { mcpTools: 'get_page' },
    { mcpTools: ['get_page', 'get_page'] },
    { mcpTools: ['unsupported_tool'] },
    { mcpTools: [false] },
  ])('rejects an invalid selection $mcpTools', async (body) => {
    await expect(validateSettings(body)).rejects.toMatchObject({ status: 400 });
  });
});
