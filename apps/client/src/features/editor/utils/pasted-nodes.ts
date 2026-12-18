import { getChangedRanges } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";

export function pastedNodes(
  paste: Transaction,
  appended: Transaction[],
  doc: Node,
  matches: (node: Node) => boolean,
) {
  const following = new Mapping();
  for (const tr of appended) following.appendMapping(tr.mapping);

  const nodes = new Map<number, Node>();
  for (const { newRange } of getChangedRanges(paste)) {
    const from = following.map(newRange.from, -1);
    const to = following.map(newRange.to);
    if (from < to) {
      doc.nodesBetween(from, to, (node, pos) => {
        if (matches(node)) nodes.set(pos, node);
      });
    }
  }
  return nodes;
}
