import { validate as isValidUUID } from 'uuid';
import type { Page } from '@docmost/db/types/entity.types';

export const WS_CACHE_TTL_MS = 30_000;
export const WS_SPACE_RESTRICTION_CACHE_PREFIX = 'ws:space-restrictions:';

export function getSpaceRoomName(spaceId: string): string {
  return `space-${spaceId}`;
}

export function getUserRoomName(userId: string): string {
  return `user-${userId}`;
}

export function getSessionRoomName(sessionId: string): string {
  return `session-${sessionId}`;
}

export const TREE_EVENTS = new Set([
  'updateOne',
  'addTreeNode',
  'moveTreeNode',
  'deleteTreeNode',
  'refetchRootTreeNodeEvent',
]);

export function getBaseRoomName(pageId: string): string {
  return `base-${pageId}`;
}

export const BASE_INBOUND_EVENTS = new Set([
  'base:subscribe',
  'base:unsubscribe',
  'base:presence',
  'base:presence:leave',
]);

const UPDATE_FIELDS = [
  'slugId',
  'title',
  'icon',
  'isBase',
  'parentPageId',
  'updatedAt',
  'coverPhoto',
  'coverPosition',
  'coverAttribution',
] as const;

// the client names the page and the change, the values come from the saved page
export function toTreeEvent(data: any, page: Page & { hasChildren?: boolean }) {
  const { operation, spaceId, payload } = data;
  const pageData = {
    id: page.id,
    slugId: page.slugId,
    title: page.title,
    icon: page.icon,
    position: page.position,
    updatedAt: page.updatedAt,
    hasChildren: page.hasChildren ?? false,
    spaceId: page.spaceId,
    parentPageId: page.parentPageId,
    isBase: page.isBase,
  };
  const { title: name, ...fields } = pageData;
  const node = { ...fields, name, children: [] };
  const index = Number.isInteger(payload?.index) ? payload.index : undefined;

  switch (operation) {
    case 'updateOne':
      return {
        operation,
        spaceId,
        entity: ['pages'],
        id: page.id,
        payload: Object.fromEntries(
          UPDATE_FIELDS.filter((field) => payload?.[field] !== undefined).map(
            (field) => [field, page[field]],
          ),
        ),
      };
    case 'addTreeNode':
      return {
        operation,
        spaceId,
        payload: {
          parentId: page.parentPageId,
          index,
          data: node,
          ...(payload.restored === true && { restored: true }),
        },
      };
    case 'moveTreeNode':
      return {
        operation,
        spaceId,
        payload: {
          id: page.id,
          parentId: page.parentPageId,
          oldParentId: isValidUUID(payload.oldParentId)
            ? payload.oldParentId
            : null,
          index,
          position: page.position,
          pageData,
        },
      };
    case 'deleteTreeNode':
      return { operation, spaceId, payload: { node } };
  }
}
