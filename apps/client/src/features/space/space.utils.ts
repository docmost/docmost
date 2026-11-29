import { ISpace } from "@/features/space/types/space.types";
import { getSpaceUrl } from "@/lib/config.ts";

export function includeSpace(
  spaces: ISpace[],
  space?: ISpace | null,
): ISpace[] {
  if (!space || spaces.some((item) => item.id === space.id)) return spaces;
  return [space, ...spaces];
}

export function isInsideSpace(pathname: string, spaceSlug: string): boolean {
  const spaceUrl = getSpaceUrl(spaceSlug).toLowerCase();
  pathname = pathname.toLowerCase();
  return pathname === spaceUrl || pathname.startsWith(spaceUrl + "/");
}
