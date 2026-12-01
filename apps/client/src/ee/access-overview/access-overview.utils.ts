import { TFunction } from "i18next";
import { IMemberAccessSpace } from "@/ee/access-overview/types/access-overview.types";

export function formatAccessRoute(
  space: Pick<IMemberAccessSpace, "isDirect" | "groups">,
  t: TFunction,
): string {
  if (space.groups.length === 0) {
    return t("Direct");
  }
  const groups = space.groups.map((group) => group.name).join(", ");
  return space.isDirect
    ? t("Direct, via {{groups}}", { groups })
    : t("Via {{groups}}", { groups });
}
