import type { Node } from '@tiptap/pm/model';

// merged cells can claim far more columns than the table has cells
export function getMaxTableColumns(table: Node): number {
  return table.children.reduce((cells, row) => cells + row.childCount, 100);
}

export function getTableColumnWidths(table: Node): number[] {
  const maxColumns = getMaxTableColumns(table);
  const widths: number[] = [];
  table.firstChild?.forEach(({ attrs }) => {
    for (let col = 0; col < attrs.colspan && widths.length < maxColumns; col++) {
      widths.push(attrs.colwidth?.[col] || 0);
    }
  });
  return widths;
}

export function getPreferredTableWidth(widths: number[]): string {
  let fixed = 0;
  let automatic = 0;
  for (const width of widths) {
    if (width) fixed += width;
    else automatic++;
  }

  // Fit three automatic columns on a phone and give wider grids room to scroll.
  return automatic
    ? `calc(${fixed}px + ${automatic} * min(8rem, 100% / 3))`
    : '';
}
