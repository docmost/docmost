import * as Y from 'yjs';
import { footnoteLayout, footnoteOrderAttribute } from './yjs-footnote-layout';

/** Set the display order without detaching definitions from their shared text. */
export function setFootnoteOrder(list: Y.XmlElement<any>, ids: string[]): void {
  if (!sameOrder(list.getAttribute(footnoteOrderAttribute), ids)) {
    list.setAttribute(footnoteOrderAttribute, ids);
  }
}

function sameOrder(stored: unknown, ids: string[]) {
  return (
    Array.isArray(stored) &&
    stored.length === ids.length &&
    stored.every((id, i) => id === ids[i])
  );
}

export function getFootnoteOrder(
  list: Y.XmlElement,
  rowOrder: Parameters<typeof footnoteLayout>[1],
  snapshot?: Y.Snapshot,
) {
  const attribute = (element: Y.XmlElement, key: string) =>
    snapshot
      ? Y.typeMapGetSnapshot(element, key, snapshot)
      : element.getAttribute(key);
  const stored = attribute(list, footnoteOrderAttribute);
  if (!Array.isArray(stored)) return;
  const { ordered } = footnoteLayout(list, rowOrder, snapshot);
  const children = (physical?: Y.XmlElement[]): Y.XmlElement[] => {
    if (ordered && !physical) return ordered.slice();
    const ids = ordered?.map((node) => attribute(node, 'data-id')) ?? stored;
    physical ??= (
      snapshot ? Y.typeListToArraySnapshot(list, snapshot) : list.toArray()
    ) as Y.XmlElement[];
    const ranks = new Map(ids.map((id, index) => [id, index]));
    const groups = new Map<number, Y.XmlElement[]>();
    const leading: Y.XmlElement[] = [];
    let group = leading;
    for (const child of physical) {
      const rank = ranks.get(attribute(child, 'data-id'));
      if (rank !== undefined) {
        if (groups.has(rank)) return physical;
        group = [];
        groups.set(rank, group);
      }
      // Offline insertions follow the physical sibling that preceded them.
      group.push(child);
    }
    return leading.concat(ids.flatMap((_, index) => groups.get(index) ?? []));
  };
  return {
    children,
    get: (index: number) => (ordered ? ordered[index] : children()[index]),
    delete(index: number, count: number) {
      const physical = list.toArray() as Y.XmlElement[];
      const remove = new Set(children(physical).slice(index, index + count));
      for (let end = physical.length; end > 0; ) {
        let start = end;
        while (start > 0 && remove.has(physical[start - 1])) start--;
        if (start < end) list.delete(start, end - start);
        end = start - 1;
      }
    },
    insert(index: number, elements: Y.XmlElement[]) {
      if (!elements.length) return;
      const visible = children();
      list.insertAfter(index ? visible[index - 1] : null, elements);
      visible.splice(index, 0, ...elements);
      setFootnoteOrder(
        list,
        visible.map((child) => child.getAttribute('data-id')),
      );
    },
  };
}
