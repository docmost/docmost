import { useEffect } from "react";
import { socketAtom } from "@/features/websocket/atoms/socket-atom.ts";
import { useAtomValue, useSetAtom } from "jotai";
import { treeDataAtom } from "@/features/page/tree/atoms/tree-data-atom.ts";
import { WebSocketEvent } from "@/features/websocket/types";
import { SpaceTreeNode } from "@/features/page/tree/types.ts";
import { treeModel } from "@/features/page/tree/model/tree-model";
import {
  toSpaceTreeNode,
  updateSpaceRoots,
} from "@/features/page/tree/utils/utils.ts";
import localEmitter from "@/lib/local-emitter.ts";

function indexByPosition(siblings: SpaceTreeNode[], position: string) {
  const index = siblings.findIndex((node) => node.position > position);
  return index === -1 ? siblings.length : index;
}

function insertReceivedNode(
  roots: SpaceTreeNode[],
  parentId: string | null,
  node: SpaceTreeNode,
  // missing when the server sends the event itself
  index?: number,
) {
  if (!parentId) {
    return treeModel.insert(
      roots,
      null,
      node,
      index ?? indexByPosition(roots, node.position),
    );
  }

  const parent = treeModel.find(roots, parentId);
  // A single child would suppress loading the full sibling list on expand.
  if (!parent || (parent.hasChildren && !parent.children?.length)) return roots;

  const next = treeModel.insert(
    roots,
    parentId,
    node,
    index ?? indexByPosition(parent.children ?? [], node.position),
  );
  return parent.hasChildren
    ? next
    : treeModel.update(next, parentId, { hasChildren: true });
}

export const useTreeSocket = () => {
  const socket = useAtomValue(socketAtom);
  const setTreeData = useSetAtom(treeDataAtom);

  useEffect(() => {
    const onMessage = (event: WebSocketEvent) => {
      switch (event.operation) {
        case "updateOne":
          if (event.entity[0] === "pages" && event.payload) {
            const { title, icon, isBase, updatedAt } = event.payload;
            const patch: Partial<SpaceTreeNode> = {};
            if (title !== undefined) patch.name = title;
            if (icon !== undefined) patch.icon = icon;
            if (isBase !== undefined) patch.isBase = isBase;
            if (updatedAt) patch.updatedAt = updatedAt;
            if (Object.keys(patch).length) {
              setTreeData((tree) => treeModel.update(tree, event.id, patch));
            }
          }
          break;
        case "addTreeNode":
          setTreeData((prev) => {
            const { data, parentId, index } = event.payload;
            if (treeModel.find(prev, data.id)) return prev;
            return updateSpaceRoots(prev, event.spaceId, (roots) =>
              insertReceivedNode(roots, parentId, data, index),
            );
          });
          break;
        case "moveTreeNode":
          setTreeData((prev) =>
            updateSpaceRoots(prev, event.spaceId, (roots) => {
              const { id, parentId, index, position, pageData } = event.payload;
              const source = treeModel.find(roots, id);
              // The sender may have expanded the old parent before we did.
              if (!source) {
                return insertReceivedNode(
                  roots,
                  parentId,
                  toSpaceTreeNode(pageData),
                  index,
                );
              }
              let next = treeModel.remove(roots, id);
              const oldParentId = source.parentPageId;
              if (oldParentId) {
                const oldParent = treeModel.find(next, oldParentId);
                if (!oldParent?.children?.length) {
                  next = treeModel.update(next, oldParentId, {
                    hasChildren: false,
                  });
                }
              }

              return insertReceivedNode(
                next,
                parentId,
                {
                  ...source,
                  position,
                  parentPageId: parentId,
                  updatedAt: pageData.updatedAt,
                },
                index,
              );
            }),
          );
          break;
        case "deleteTreeNode":
          setTreeData((prev) => {
            if (!treeModel.find(prev, event.payload.node.id)) return prev;
            let next = treeModel.remove(prev, event.payload.node.id);
            // Mirror the emitter's hasChildren bookkeeping so both clients
            // converge to the same chevron state when the last child is deleted.
            const parentPageId = event.payload.node.parentPageId;
            if (parentPageId) {
              const parent = treeModel.find(next, parentPageId);
              if (!parent?.children?.length) {
                next = treeModel.update(next, parentPageId, {
                  hasChildren: false,
                } as Partial<SpaceTreeNode>);
              }
            }
            return next;
          });
          break;
      }
    };
    localEmitter.on("message", onMessage);
    socket?.on("message", onMessage);
    return () => {
      localEmitter.off("message", onMessage);
      socket?.off("message", onMessage);
    };
  }, [socket, setTreeData]);
};
