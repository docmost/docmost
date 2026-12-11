import { useMemo, useState } from "react";

export type SortOrder = "asc" | "desc";

export type SortState<K extends string> = {
  key: K;
  order: SortOrder;
};

export function useTableSort<T, K extends string>(
  rows: T[],
  accessors: Record<K, (row: T) => number | string | null>,
  initial: SortState<K>,
) {
  const [sort, setSort] = useState<SortState<K>>(initial);

  const sorted = useMemo(() => {
    const accessor = accessors[sort.key];
    const direction = sort.order === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const left = accessor(a);
      const right = accessor(b);
      if (left === right) return 0;
      if (left === null) return 1;
      if (right === null) return -1;
      if (typeof left === "string" && typeof right === "string") {
        return direction * left.localeCompare(right);
      }
      return direction * (Number(left) - Number(right));
    });
    // accessors are recreated each render; the sort key fully describes them
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);

  const toggle = (key: K, defaultOrder: SortOrder = "desc") => {
    setSort((current) =>
      current.key === key
        ? { key, order: current.order === "asc" ? "desc" : "asc" }
        : { key, order: defaultOrder },
    );
  };

  return { sorted, sort, toggle };
}
