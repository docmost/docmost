import type { UserRef } from "@/ee/base/types/base.types";
import type { PageProperty } from "./page-property.types";

export function hasPagePropertyValue({
  type,
  value,
}: Pick<PageProperty, "type" | "value">) {
  return (
    value !== null &&
    value !== undefined &&
    value !== "" &&
    !(type === "verificationStatus" && value === "none") &&
    (!Array.isArray(value) || value.length > 0)
  );
}

export function pagePropertyPeople(
  { value, people }: Pick<PageProperty, "value" | "people">,
  unnamed: string,
): UserRef[] {
  const ids: string[] = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? [value]
      : [];
  const byId = new Map(people?.map((person) => [person.id, person]));
  return ids.map((id) => {
    const person = byId.get(id);
    return person
      ? { ...person, name: person.name || unnamed }
      : { id, name: null, avatarUrl: null };
  });
}
