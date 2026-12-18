import {
  instantToYmd,
  isYmd,
  partKind,
} from "@docmost/base-formula/client";

export const MIN_PICKER_DATE = "0100-01-01";
export const MAX_PICKER_DATE = "9999-12-31";

export { readDateCell, dateCellsEqual } from "@docmost/base-formula/client";

export function partDayIn(part: string, timeZone: string): string | null {
  if (partKind(part) === "date") return part;
  if (partKind(part) !== "datetime") return null;
  try {
    const day = instantToYmd(part, timeZone);
    return isYmd(day) ? day : null;
  } catch {
    return null;
  }
}
