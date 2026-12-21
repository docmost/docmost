export const MCP_TOOLS: readonly {
  name: string;
  scope: 'read' | 'write';
  defaultEnabled: boolean;
  group: string;
  description: string;
}[] = [
  {
    name: 'search_pages',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description: 'Search for pages across spaces.',
  },
  {
    name: 'get_page',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description: 'Read a page and its properties.',
  },
  {
    name: 'list_pages',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description: 'List pages, starting with the most recently updated.',
  },
  {
    name: 'list_child_pages',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description: 'List subpages or top-level pages in a space.',
  },
  {
    name: 'search_in_page',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description: 'Find text and table rows within a page.',
  },
  {
    name: 'read_page_sections',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description: 'Read specific sections of a page.',
  },
  {
    name: 'get_page_schema',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description: 'Look up supported page elements and their attributes.',
  },
  {
    name: 'search_attachments',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description: 'Search the contents of attached files.',
  },
  {
    name: 'list_page_attachments',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description: 'List the files attached to a page.',
  },
  {
    name: 'get_attachment',
    scope: 'read',
    defaultEnabled: true,
    group: 'Read content',
    description:
      'Read a file’s details and get a download link when public sharing is allowed.',
  },
  {
    name: 'update_page',
    scope: 'write',
    defaultEnabled: true,
    group: 'Update content',
    description: 'Rename a page, add content or replace the entire page body.',
  },
  {
    name: 'edit_page',
    scope: 'write',
    defaultEnabled: true,
    group: 'Update content',
    description: 'Edit text, blocks and tables within a page.',
  },
  {
    name: 'move_page',
    scope: 'write',
    defaultEnabled: true,
    group: 'Update content',
    description: 'Move a page within its space.',
  },
  {
    name: 'move_page_to_space',
    scope: 'write',
    defaultEnabled: true,
    group: 'Update content',
    description: 'Move a page and its subpages to another space.',
  },
  {
    name: 'upload_attachment',
    scope: 'write',
    defaultEnabled: true,
    group: 'Update content',
    description: 'Upload a file to a page.',
  },
  {
    name: 'create_page',
    scope: 'write',
    defaultEnabled: true,
    group: 'Create content',
    description: 'Create a page from scratch or from a template.',
  },
  {
    name: 'duplicate_page',
    scope: 'write',
    defaultEnabled: true,
    group: 'Create content',
    description:
      'Duplicate a page and its subpages in the same space or another space.',
  },
  {
    name: 'copy_page_to_space',
    scope: 'write',
    defaultEnabled: true,
    group: 'Create content',
    description: 'Copy a page and its subpages to another space.',
  },
  {
    name: 'get_comments',
    scope: 'read',
    defaultEnabled: true,
    group: 'Comments',
    description: 'Read comments on a page.',
  },
  {
    name: 'create_comment',
    scope: 'write',
    defaultEnabled: true,
    group: 'Comments',
    description: 'Add a comment or reply to an existing one.',
  },
  {
    name: 'update_comment',
    scope: 'write',
    defaultEnabled: true,
    group: 'Comments',
    description: 'Edit the connected user’s own comments.',
  },
  {
    name: 'list_spaces',
    scope: 'read',
    defaultEnabled: true,
    group: 'Spaces',
    description: 'List spaces the connected user can access.',
  },
  {
    name: 'get_space',
    scope: 'read',
    defaultEnabled: true,
    group: 'Spaces',
    description: 'View space details and member count.',
  },
  {
    name: 'create_space',
    scope: 'write',
    defaultEnabled: true,
    group: 'Spaces',
    description: 'Create a space in the workspace.',
  },
  {
    name: 'update_space',
    scope: 'write',
    defaultEnabled: true,
    group: 'Spaces',
    description: 'Change a space’s name, URL or description.',
  },
  {
    name: 'list_templates',
    scope: 'read',
    defaultEnabled: true,
    group: 'Templates',
    description: 'List available page templates.',
  },
  {
    name: 'get_template',
    scope: 'read',
    defaultEnabled: true,
    group: 'Templates',
    description: 'Read the contents of a page template.',
  },
  {
    name: 'get_current_user',
    scope: 'read',
    defaultEnabled: true,
    group: 'Users',
    description: 'View the connected user’s profile and workspace details.',
  },
  {
    name: 'list_workspace_members',
    scope: 'read',
    defaultEnabled: true,
    group: 'Users',
    description: 'List and search workspace members.',
  },
];

export const MCP_TOOL_NAMES = MCP_TOOLS.map((tool) => tool.name);
export const DEFAULT_MCP_TOOL_NAMES = MCP_TOOLS.filter(
  (tool) => tool.defaultEnabled,
).map((tool) => tool.name);
