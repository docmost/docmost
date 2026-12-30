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

function setup() {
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
  return { store, socket, parent, page, unmount };
}

it("keeps unopened branches lazy when pages arrive over the socket", () => {
  const { store, socket, parent, page, unmount } = setup();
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
      pageData: {
        id: page.id,
        slugId: page.slugId,
        title: page.name,
        icon: page.icon,
        isBase: page.isBase,
        spaceId: page.spaceId,
        position: "a0",
        parentPageId: parent.id,
        hasChildren: false,
        updatedAt: new Date(),
      },
    },
  });
  expect(store.get(treeDataAtom)).toEqual([parent]);

  const loaded = { ...page, parentPageId: parent.id };
  store.set(treeDataAtom, [{ ...parent, children: [loaded] }]);
  add();
  expect(store.get(treeDataAtom)[0].children).toEqual([loaded, added]);
  unmount();
});

it("places pages by their position when the event has no index", () => {
  const { store, socket, parent, page, unmount } = setup();
  const child = (id: string, position: string) => ({
    ...page,
    id,
    position,
    parentPageId: parent.id,
  });
  store.set(treeDataAtom, [
    { ...parent, children: [child("first", "a0"), child("last", "a2")] },
    page,
  ]);
  const added = [
    child("copy", "a1"),
    child("new", "a3"),
    { ...page, id: "root copy", position: "a0V" },
    { ...page, id: "new root", position: "a2" },
  ];
  for (const data of added) {
    socket.emit("message", {
      operation: "addTreeNode",
      spaceId: "team",
      payload: { parentId: data.parentPageId, data },
    });
  }

  const ids = (nodes: SpaceTreeNode[]) => nodes.map((node) => node.id);
  const roots = store.get(treeDataAtom);
  expect(ids(roots)).toEqual(["parent", "root copy", "page", "new root"]);
  expect(ids(roots[0].children)).toEqual(["first", "copy", "last", "new"]);

  socket.emit("message", {
    operation: "moveTreeNode",
    spaceId: "team",
    payload: {
      id: page.id,
      parentId: null,
      oldParentId: null,
      position: "a4",
      pageData: {
        ...page,
        title: page.name,
        icon: null,
        isBase: false,
        position: "a4",
        updatedAt: new Date(),
      },
    },
  });
  expect(ids(store.get(treeDataAtom))).toEqual([
    "parent",
    "root copy",
    "new root",
    "page",
  ]);
  unmount();
});

it("shows a page moved from an unopened branch into a loaded branch", () => {
  const { store, socket, parent, page, unmount } = setup();
  const sibling = { ...page, id: "sibling", parentPageId: page.id };
  store.set(treeDataAtom, [
    parent,
    { ...page, hasChildren: true, children: [sibling] },
  ]);
  const updatedAt = new Date();
  socket.emit("message", {
    operation: "moveTreeNode",
    spaceId: "team",
    payload: {
      id: "moved",
      oldParentId: parent.id,
      parentId: page.id,
      index: 0,
      position: "a0",
      pageData: {
        id: "moved",
        slugId: "overview",
        title: "Overview",
        icon: null,
        isBase: true,
        spaceId: "team",
        position: "a0",
        parentPageId: page.id,
        hasChildren: true,
        updatedAt,
      },
    },
  });
  const [unopened, destination] = store.get(treeDataAtom);
  expect(unopened).toBe(parent);
  expect(destination.children).toEqual([
    expect.objectContaining({
      id: "moved",
      name: "Overview",
      isBase: true,
      hasChildren: true,
      updatedAt,
    }),
    sibling,
  ]);
  unmount();
});
