import { Box, Stack, Table, Text } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { PagePropertyValue } from "@/ee/page-properties/page-property-value";
import { getDescriptor } from "@/ee/base/property-types/property-type.registry";
import type { SelectTypeOptions } from "@/ee/base/types/base.types";
import type {
  VerificationProperty,
  VerificationPropertyChange,
} from "../types/page-verification.types";

const settingLabels: Record<string, string> = {
  choices: "Choices",
  disableColors: "Disable colors",
  defaultValue: "Default value",
  richText: "Rich text",
  format: "Format",
  separators: "Separators",
  precision: "Decimal places",
  currencyCode: "Currency code",
  currencySymbol: "Currency symbol",
  unit: "Unit",
  dateFormat: "Date format",
  timeFormat: "Time format",
  includeTime: "Include time",
};

function PropertySettings({ property }: { property: VerificationProperty }) {
  const { t } = useTranslation();
  const options = property.typeOptions ?? {};
  const { choices = [], choiceOrder = [] } = options as SelectTypeOptions;
  const choiceIds = [...new Set([...choiceOrder, ...choices.map((c) => c.id)])];
  return Object.entries(options).map(([key, value]) => {
    if (!settingLabels[key]) return null;
    let display;
    if (key === "choices") {
      display =
        choiceIds
          .flatMap((id) => {
            const choice = choices.find((c) => c.id === id);
            return choice
              ? [
                  `${choice.name} (${[choice.color, choice.category].filter(Boolean).join(", ")})`,
                ]
              : [];
          })
          .join(", ") || t("No value");
    } else if (key === "defaultValue") {
      display = <PagePropertyValue compact property={{ ...property, value }} />;
    } else {
      display =
        typeof value === "boolean" ? t(value ? "Yes" : "No") : String(value);
    }
    return (
      <Text key={key} component="div" size="xs" c="dimmed">
        {t(settingLabels[key])} · {display}
      </Text>
    );
  });
}

function ReviewProperty({
  property,
  settings,
  position,
}: {
  property: VerificationProperty | null;
  settings: boolean;
  position?: number;
}) {
  const { t } = useTranslation();
  if (!property)
    return (
      <Text size="sm" c="dimmed">
        {t("Property absent")}
      </Text>
    );
  return (
    <Stack gap={2}>
      <Text fw={500} size="sm">
        {property.name}
      </Text>
      <Text size="xs" c="dimmed">
        {t(getDescriptor(property.type).labelKey)}
      </Text>
      <Box>
        <PagePropertyValue compact property={property} />
      </Box>
      {position !== undefined && (
        <Text size="xs" c="dimmed">
          {t("Position {{position}}", { position })}
        </Text>
      )}
      {settings && <PropertySettings property={property} />}
    </Stack>
  );
}

export function VerificationPropertyChanges({
  changes,
}: {
  changes?: VerificationPropertyChange[] | null;
}) {
  const { t } = useTranslation();
  if (changes === null)
    return (
      <Text mb="md" size="sm" c="dimmed">
        {t("Page properties were not recorded for this version.")}
      </Text>
    );
  if (!changes?.length) return null;
  return (
    <Box mb="lg">
      <Text fw={600} mb="xs">
        {t("Property changes")}
      </Text>
      <Table
        layout="fixed"
        style={{ overflowWrap: "anywhere" }}
        aria-label={t("Property changes")}
      >
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{t("Before")}</Table.Th>
            <Table.Th>{t("After")}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {changes.map(({ before, after, settingsChanged, moved }) => (
            <Table.Tr key={before?.id ?? after?.id}>
              <Table.Td>
                <ReviewProperty
                  property={before}
                  settings={settingsChanged || !before || !after}
                  position={moved?.from}
                />
              </Table.Td>
              <Table.Td>
                <ReviewProperty
                  property={after}
                  settings={settingsChanged || !before || !after}
                  position={moved?.to}
                />
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
    </Box>
  );
}
