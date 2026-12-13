import { renderHook } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import mitt from "mitt";
import type { Socket } from "socket.io-client";
import { expect, it } from "vitest";
import { treeDataAtom } from "@/features/page/tree/atoms/tree-data-atom";
import type { SpaceTreeNode } from "@/features/page/tree/types";
import { socketAtom } from "./atoms/socket-atom";
import type { WebSocketEvent } from "./types";
import { useTreeSocket } from "./use-tree-socket";

it("keeps unopened branches lazy when pages arrive over the socket", () => {
  const store = createStore();
  const socket = mitt<{ message: WebSocketEvent }>();
  store.set(socketAtom, socket as unknown as Socket);
  const parent: SpaceTreeNode = {
    id: "parent",
    name: "Handbook",
    slugId: "handbook",
    spaceId: "team",
    position: "a0",
    parentPageId: null,
    hasChildren: true,
    children: [],
  };
  const page = { ...parent, id: "page", hasChildren: false, position: "a1" };
  store.set(treeDataAtom, [parent, page]);
  const { unmount } = renderHook(useTreeSocket, {
    wrapper: ({ children }) => <Provider store={store}>{children}</Provider>,
  });
  const added = { ...page, id: "added", parentPageId: parent.id };
  const add = () =>
    socket.emit("message", {
      operation: "addTreeNode",
      spaceId: "team",
      payload: { parentId: parent.id, index: 1, data: added },
    });
  add();
  expect(store.get(treeDataAtom)).toEqual([parent, page]);
  socket.emit("message", {
    operation: "moveTreeNode",
    spaceId: "team",
    payload: {
      id: page.id,
      oldParentId: null,
      parentId: parent.id,
      index: 0,
      position: "a0",
      pageData: { updatedAt: new Date() },
    },
  });
  expect(store.get(treeDataAtom)).toEqual([parent]);

  const loaded = { ...page, parentPageId: parent.id };
  store.set(treeDataAtom, [{ ...parent, children: [loaded] }]);
  add();
  expect(store.get(treeDataAtom)[0].children).toEqual([loaded, added]);
  unmount();
});
