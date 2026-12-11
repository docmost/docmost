import {
  ActionIcon,
  Autocomplete,
  Button,
  Flex,
  InputBase,
  NumberInput,
  Select,
  Stack,
  TextInput,
} from "@mantine/core";
import { IconChevronDown, IconPlus, IconX } from "@tabler/icons-react";
import { randomId, useDebouncedValue } from "@mantine/hooks";
import { useTranslation } from "react-i18next";
import type { PageProperty, PagePropertyType } from "../page-property.types";
import type { SelectTypeOptions } from "@/ee/base/types/base.types";
import { CreatorFilterMenu } from "@/features/search/components/creator-filter-menu";
import { useWorkspaceLabelsQuery } from "@/features/label/queries/label-query";
import { normalizeLabelName } from "@/features/label/utils/normalize-label";
import {
  pagePropertyName,
  VERIFICATION_STATUSES,
  verificationPropertyStatusLabel,
} from "../page-property-descriptor";

const operators = {
  eq: "Is",
  contains: "Contains",
  gt: "Greater than",
  lt: "Less than",
  empty: "Is empty",
  notEmpty: "Is not empty",
} as const;
type Operator = keyof typeof operators;
export type ReportFilter = {
  id: string;
  fieldId: string;
  fieldType: PagePropertyType;
  operator: Operator;
  value: string | number | boolean;
  creatorName?: string;
};

function availableOperators(type: PagePropertyType): Operator[] {
  const empty: Operator[] = ["empty", "notEmpty"];
  switch (type) {
    case "number":
    case "date":
      return ["eq", "gt", "lt", ...empty];
    case "multiSelect":
    case "pageLabels":
      return ["contains", ...empty];
    case "select":
    case "status":
    case "checkbox":
    case "verificationStatus":
    case "pageCreator":
      return ["eq", ...empty];
    default:
      return ["contains", "eq", ...empty];
  }
}

function initialFilter(property: PageProperty, id: string): ReportFilter {
  return {
    id,
    fieldId: property.id,
    fieldType: property.type,
    operator: availableOperators(property.type)[0],
    value: property.type === "checkbox" ? true : "",
    creatorName: undefined,
  };
}

function needsValue(filter: ReportFilter) {
  return filter.operator !== "empty" && filter.operator !== "notEmpty";
}

export function reportFilterValue(filter: ReportFilter) {
  if (!needsValue(filter)) return undefined;
  return filter.fieldType === "pageLabels"
    ? normalizeLabelName(String(filter.value))
    : filter.value;
}

const valueStyle = { flex: "1 1 9rem" };

function LabelFilterValue({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const { t } = useTranslation();
  const [query] = useDebouncedValue(value, 200);
  const labels = useWorkspaceLabelsQuery(normalizeLabelName(query), true);
  return (
    <Autocomplete
      aria-label={t("Filter value")}
      placeholder={t("Label name")}
      size="xs"
      style={valueStyle}
      data={labels.data?.items.map((label) => label.name) ?? []}
      filter={({ options }) => options}
      value={value}
      onChange={onChange}
    />
  );
}

function FilterValueInput({
  field,
  filter,
  onChange,
  onRemove,
}: {
  field: PageProperty;
  filter: ReportFilter;
  onChange: (value: ReportFilter["value"], creatorName?: string) => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const props = {
    size: "xs",
    "aria-label": t("Filter value"),
    style: valueStyle,
  };
  const { value } = filter;
  switch (field.type) {
    case "verificationStatus":
      return (
        <Select
          {...props}
          value={String(value) || null}
          allowDeselect={false}
          data={VERIFICATION_STATUSES.map((status) => ({
            value: status,
            label: verificationPropertyStatusLabel(status, t),
          }))}
          onChange={(status) => status && onChange(status)}
        />
      );
    case "pageLabels":
      return <LabelFilterValue value={String(value)} onChange={onChange} />;
    case "pageCreator":
      return (
        <CreatorFilterMenu
          value={String(value) || null}
          onChange={(user) =>
            user ? onChange(user.id, user.name) : onRemove()
          }
        >
          <InputBase
            component="button"
            type="button"
            pointer
            {...props}
            aria-describedby={
              filter.creatorName ? `creator-${filter.id}` : undefined
            }
            rightSection={<IconChevronDown size={14} aria-hidden />}
          >
            <span id={`creator-${filter.id}`}>
              {filter.creatorName || t("Find a user")}
            </span>
          </InputBase>
        </CreatorFilterMenu>
      );
    case "checkbox":
      return (
        <Select
          {...props}
          value={String(value)}
          allowDeselect={false}
          data={[
            { value: "true", label: t("Yes") },
            { value: "false", label: t("No") },
          ]}
          onChange={(v) => onChange(v === "true")}
        />
      );
    case "number":
      return (
        <NumberInput
          {...props}
          value={typeof value === "boolean" ? "" : value}
          onChange={(v) => onChange(v)}
        />
      );
    case "select":
    case "multiSelect":
    case "status":
      return (
        <>
          <TextInput
            {...props}
            list={`report-choice-${filter.id}`}
            value={String(value)}
            onChange={(e) => onChange(e.currentTarget.value)}
          />
          <datalist id={`report-choice-${filter.id}`}>
            {((field.typeOptions as SelectTypeOptions).choices ?? []).map(
              (choice) => (
                <option key={choice.id} value={choice.name} />
              ),
            )}
          </datalist>
        </>
      );
    default:
      return (
        <TextInput
          {...props}
          type={field.type === "date" ? "date" : "text"}
          value={String(value)}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      );
  }
}

export function ReportFilters({
  fields,
  filters,
  onChange,
}: {
  fields: PageProperty[];
  filters: ReportFilter[];
  onChange: (filters: ReportFilter[]) => void;
}) {
  const { t } = useTranslation();
  const change = (id: string, patch: Partial<ReportFilter>) =>
    onChange(
      filters.map((filter) =>
        filter.id === id ? { ...filter, ...patch } : filter,
      ),
    );
  return (
    <Stack gap="xs">
      {filters.map((filter) => {
        const field = fields.find((property) => property.id === filter.fieldId);
        if (!field) return null;
        const remove = () =>
          onChange(filters.filter((item) => item.id !== filter.id));
        return (
          <Flex key={filter.id} gap="xs" align="center" wrap="wrap">
            <Select
              size="xs"
              aria-label={t("Filter property")}
              allowDeselect={false}
              style={{ flex: "1 1 10rem" }}
              value={filter.fieldId}
              data={fields.map((p) => ({
                value: p.id,
                label: pagePropertyName(p, t),
              }))}
              onChange={(id) => {
                const next = fields.find((p) => p.id === id);
                if (next) change(filter.id, initialFilter(next, filter.id));
              }}
            />
            <Select
              size="xs"
              aria-label={t("Filter operator")}
              allowDeselect={false}
              style={{ flex: "1 1 8rem" }}
              value={filter.operator}
              data={availableOperators(field.type).map((op) => ({
                value: op,
                label: t(
                  field.type === "date" && op === "gt"
                    ? "After"
                    : field.type === "date" && op === "lt"
                      ? "Before"
                      : operators[op],
                ),
              }))}
              onChange={(op) =>
                op && change(filter.id, { operator: op as Operator })
              }
            />
            {needsValue(filter) && (
              <FilterValueInput
                field={field}
                filter={filter}
                onChange={(value, creatorName) =>
                  change(filter.id, { value, creatorName })
                }
                onRemove={remove}
              />
            )}
            <ActionIcon
              size="sm"
              variant="subtle"
              color="gray"
              aria-label={t("Remove filter")}
              onClick={remove}
            >
              <IconX size={15} />
            </ActionIcon>
          </Flex>
        );
      })}
      <Button
        variant="subtle"
        size="compact-xs"
        style={{ alignSelf: "flex-start" }}
        leftSection={<IconPlus size={14} />}
        disabled={fields.length === 0 || filters.length >= 12}
        onClick={() =>
          onChange([...filters, initialFilter(fields[0], randomId())])
        }
      >
        {t("Add filter")}
      </Button>
    </Stack>
  );
}
