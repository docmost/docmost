import { useTranslation } from "react-i18next";
import type { PageProperty } from "./page-property.types";
import { pagePropertyName } from "./page-property-descriptor";
import { PagePropertyValue } from "./page-property-value";
import classes from "./page-properties.module.css";

export type PrintedProperty = Pick<
  PageProperty,
  "id" | "name" | "type" | "typeOptions" | "value" | "people"
>;

export function PrintedPageProperties({
  properties,
}: {
  properties: PrintedProperty[];
}) {
  const { t } = useTranslation();
  if (!properties.length) return null;

  return (
    <dl className={classes.printed} aria-label={t("Properties")}>
      {properties.map((property) => (
        <div key={property.id} data-type={property.type}>
          <dt>{pagePropertyName(property, t)}</dt>
          <dd>
            <PagePropertyValue property={property} compact links />
          </dd>
        </div>
      ))}
    </dl>
  );
}
