import { Fragment, Mark, type Node } from '@tiptap/pm/model';

type InlineMarkRun = { type: string; marks: readonly Mark[] };

const missingTextAnchor =
  'Formatting on hardBreak cannot be preserved in collaboration. Apply it to adjacent text.';

// Yjs stores marks on text. Each mark on a break must reach text in the same run.
export function checkInlineMarkRuns(children: InlineMarkRun[]): void {
  let fromText: readonly Mark[] = Mark.none;
  let awaitingText: readonly Mark[] = Mark.none;
  for (const { type, marks } of children) {
    if (awaitingText.some((mark) => !mark.isInSet(marks))) {
      throw new RangeError(missingTextAnchor);
    }
    if (type === 'text') {
      fromText = marks;
      awaitingText = Mark.none;
    } else if (type === 'hardBreak') {
      fromText = fromText.filter((mark) => mark.isInSet(marks));
      awaitingText = marks.filter((mark) => !mark.isInSet(fromText));
    } else {
      if (marks.length) {
        throw new RangeError(
          `Formatting on ${type} cannot be preserved in collaboration.`,
        );
      }
      fromText = Mark.none;
    }
  }
  if (awaitingText.length) throw new RangeError(missingTextAnchor);
}

export function normalizeInlineMarks(node: Node): Node {
  if (node.isText) return node;
  if (node.marks.length) {
    throw new RangeError(
      `Formatting on ${node.type.name} cannot be preserved in collaboration.`,
    );
  }
  if (node.children.some((child) => !child.isText && child.marks.length)) {
    checkInlineMarkRuns(
      node.children.map((child) => ({
        type: child.type.name,
        marks: child.marks,
      })),
    );
  }
  let children: Node[] | undefined;
  node.forEach((child, _offset, i) => {
    const next =
      child.type.name === 'hardBreak'
        ? child.mark(Mark.none)
        : normalizeInlineMarks(child);
    if (next !== child) {
      children ??= [...node.children];
      children[i] = next;
    }
  });
  return children ? node.copy(Fragment.fromArray(children)) : node;
}
