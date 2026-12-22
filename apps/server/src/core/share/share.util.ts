import { Node } from '@tiptap/pm/model';
import type { Space, Workspace } from '@docmost/db/types/entity.types';

export function isPublicSharingAllowed(
  workspaceSettings: Workspace['settings'],
  spaceSettings: Space['settings'],
): boolean {
  type Settings = { sharing?: { disabled?: boolean } };
  return (
    (workspaceSettings as Settings)?.sharing?.disabled !== true &&
    (spaceSettings as Settings)?.sharing?.disabled !== true
  );
}

export function isPublicSpacePublishingEnabled(
  workspace: Workspace,
  enabledOnServer: boolean,
): boolean {
  const settings = workspace.settings as {
    publicSpaces?: { enabled?: boolean };
  };
  return enabledOnServer && settings?.publicSpaces?.enabled === true;
}

export function updateAttachmentAttr(
  node: Node,
  attr: 'src' | 'url',
  token: string,
) {
  const attrVal = node.attrs[attr];
  if (
    attrVal &&
    (attrVal.startsWith('/files') || attrVal.startsWith('/api/files'))
  ) {
    // @ts-ignore
    node.attrs[attr] = updateAttachmentUrl(attrVal, token);
  }
}

export function updateAttachmentUrl(src: string, jwtToken: string) {
  const updatedSrc = src.replace('/files/', '/files/public/');
  const separator = updatedSrc.includes('?') ? '&' : '?';
  return `${updatedSrc}${separator}jwt=${jwtToken}`;
}
