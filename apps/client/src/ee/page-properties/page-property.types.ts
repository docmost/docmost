import type {
  IBaseProperty,
  SelectTypeOptions,
  TypeOptions,
  UserRef,
} from "@/ee/base/types/base.types";

export const CUSTOM_PAGE_PROPERTY_TYPES = [
  "text",
  "longText",
  "number",
  "status",
  "select",
  "multiSelect",
  "date",
  "person",
  "checkbox",
  "url",
  "email",
] as const;

export const SYSTEM_PAGE_PROPERTY_TYPES = [
  "verificationStatus",
  "pageLabels",
  "pageCreator",
] as const;

export type CustomPagePropertyType =
  (typeof CUSTOM_PAGE_PROPERTY_TYPES)[number];
export type SystemPagePropertyType =
  (typeof SYSTEM_PAGE_PROPERTY_TYPES)[number];
export type PagePropertyType = CustomPagePropertyType | SystemPagePropertyType;

export function isSystemPagePropertyType(
  type: PagePropertyType,
): type is SystemPagePropertyType {
  return SYSTEM_PAGE_PROPERTY_TYPES.some((kind) => kind === type);
}

export type PageProperty<T extends PagePropertyType = PagePropertyType> = Omit<
  IBaseProperty,
  "type"
> & {
  type: T;
  scope: "page";
  schemaVersion: number;
  value: unknown;
  people?: UserRef[];
};

export type CustomPageProperty = PageProperty<CustomPagePropertyType>;

export function isCustomPageProperty(
  property: PageProperty,
): property is CustomPageProperty {
  return !isSystemPagePropertyType(property.type);
}

export type PagePropertyDefinition = {
  name: string;
  type: CustomPagePropertyType;
  typeOptions: TypeOptions;
};

export type SavePagePropertyChoices = (
  options: SelectTypeOptions,
  expectedSchemaVersion: number,
) => Promise<CustomPageProperty>;

export type PagePropertyValueEdit = {
  expectedSchemaVersions: Record<string, number>;
  pickedPerson?: UserRef;
} & (
  | { values: Record<string, unknown>; expectedValues: Record<string, unknown> }
  | { selectionChanges: Record<string, Record<string, boolean>> }
);

export type PagePropertyList = {
  properties: PageProperty[];
  permissions: { canEdit: boolean };
};

export type PagePropertyChange =
  | ({ action: "create" } & PagePropertyDefinition)
  | { action: "create"; type: SystemPagePropertyType }
  | ({
      action: "update";
      propertyId: string;
      expectedSchemaVersion: number;
      expectedValue: unknown;
      timeZone?: string;
    } & Partial<PagePropertyDefinition>)
  | {
      action: "delete";
      propertyId: string;
      expectedSchemaVersion: number;
      expectedValue: unknown;
    }
  | {
      action: "reorder";
      propertyId: string;
      position: string;
      expectedSchemaVersion: number;
    }
  | ({ action: "values/update" } & PagePropertyValueEdit);
