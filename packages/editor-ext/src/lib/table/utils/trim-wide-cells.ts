import type { Node } from "@tiptap/pm/model";
import { Plugin, type Transaction } from "@tiptap/pm/state";
import { TableMap } from "@tiptap/pm/tables";

// The last columns are not needed while no cell starts in them and a row lacks them.
function countNeededColumns({ map, width, height }: TableMap): number {
  const rows = Array.from({ length: height }, (_, row) => row * width);
  const isNeeded = (column: number) =>
    rows.every((row) => map[row + column]) ||
    rows.some(
      (row) =>
        map[row + column] && map[row + column] !== map[row + column - 1],
    );
  let columns = width;
  while (columns > 1 && !isNeeded(columns - 1)) columns -= 1;
  return columns;
}

function trimTable(tr: Transaction, table: Node, tablePos: number) {
  const tableMap = TableMap.get(table);
  if (!tableMap.problems?.some(({ type }) => type === "missing")) return;

  const { map, width } = tableMap;
  const columns = countNeededColumns(tableMap);
  if (columns === width) return;
  for (let i = columns; i < map.length; i += width) {
    const pos = map[i];
    if (!pos || pos === map[i - width]) continue;
    const extra = map
      .slice(i, i + width - columns)
      .filter((cell) => cell === pos).length;
    const { attrs } = table.nodeAt(pos)!;
    const colspan = attrs.colspan - extra;
    const widths: number[] = attrs.colwidth ?? [];
    const trimmed = widths.slice(colspan).reduce((sum, width) => sum + width, 0);
    tr.setNodeMarkup(tablePos + 1 + pos, null, {
      ...attrs,
      colspan,
      colwidth:
        attrs.colwidth &&
        widths
          .slice(0, colspan)
          .map((width) => width + Math.round(trimmed / colspan)),
    });
  }
}

// An imported title can span far more columns than its table has, such as "100%".
// tableEditing would add a cell to every other row for each of them.
export function trimWideCells(): Plugin {
  return new Plugin({
    appendTransaction(_transactions, oldState, { doc, tr }) {
      const from = doc.content.findDiffStart(oldState.doc.content);
      if (from === null) return null;
      const to = doc.content.findDiffEnd(oldState.doc.content)!.a;
      doc.nodesBetween(from, Math.max(from, to), (node, pos) => {
        if (node.type.spec.tableRole === "table") trimTable(tr, node, pos);
      });
      return tr.docChanged ? tr : null;
    },
  });
}
