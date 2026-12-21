import { replaceEqualDeep } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  Button,
  Checkbox,
  Divider,
  Group,
  Modal,
  Select,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { IconCheck, IconLock, IconTrash } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { PropertyOptions } from "@/ee/base/components/property/property-options";
import { isLossyConversion } from "@/ee/base/components/property/conversion-warning";
import { PropertyChangeConfirmation } from "@/ee/base/components/property/property-change-confirmation";
import { RemoveTimeConfirmation } from "@/ee/base/components/property/remove-time-confirmation";
import { useViewerDateContext } from "@/ee/base/hooks/use-viewer-date-context";
import {
  CHOICE_TYPES,
  defaultTypeOptionsFor,
  typeOptionsForConversion,
} from "@/ee/base/property-types/property-type.registry";
import type {
  PersonTypeOptions,
  TypeOptions,
} from "@/ee/base/types/base.types";
import { dateTypeOptionsOf } from "@/ee/base/utils/date-format";
import {
  CUSTOM_PAGE_PROPERTY_TYPES,
  SYSTEM_PAGE_PROPERTY_TYPES,
  isCustomPageProperty,
  isSystemPagePropertyType,
  type CustomPageProperty,
  type PageProperty,
  type PagePropertyChange,
  type PagePropertyType,
} from "./page-property.types";
import {
  getPagePropertyDescriptor,
  pagePropertyName,
  SYSTEM_PAGE_PROPERTIES,
} from "./page-property-descriptor";
import classes from "./page-properties.module.css";

type Props = {
  pageId: string;
  properties: PageProperty[];
  property?: PageProperty;
  onClose: () => void;
  onSave: (change: PagePropertyChange, onSuccess: () => void) => void;
  saving: boolean;
  suspended: boolean;
};

export function PagePropertyDialog(props: Props) {
  const { t } = useTranslation();
  const { property, onClose, onSave, saving } = props;
  if (!property) return <PagePropertyForm {...props} property={undefined} />;
  if (isCustomPageProperty(property))
    return <PagePropertyForm {...props} property={property} />;
  if (props.suspended) return null;
  return (
    <Modal
      opened
      onClose={onClose}
      centered
      size="sm"
      title={t("Remove property")}
      closeButtonProps={{ "aria-label": t("Close") }}
    >
      <Stack>
        <Text size="sm">
          {t("Remove {{name}} from this page?", {
            name: pagePropertyName(property, t),
          })}
        </Text>
        <Group justify="flex-end" gap="xs">
          <Button variant="default" size="xs" onClick={onClose}>
            {t("Cancel")}
          </Button>
          <Button
            color="red"
            size="xs"
            loading={saving}
            onClick={() =>
              onSave(
                {
                  action: "delete",
                  propertyId: property.id,
                  expectedSchemaVersion: property.schemaVersion,
                  expectedValue: null,
                },
                onClose,
              )
            }
          >
            {t("Remove property")}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function PagePropertyForm({
  pageId,
  properties,
  property,
  onClose,
  onSave,
  saving,
  suspended,
}: Omit<Props, "property"> & { property?: CustomPageProperty }) {
  const { t } = useTranslation();
  const { timeZone } = useViewerDateContext();
  const [name, setName] = useState(property?.name ?? "");
  const [config, setConfig] = useState(() => ({
    type: property?.type ?? ("text" as PagePropertyType),
    typeOptions: property?.typeOptions ?? defaultTypeOptionsFor("text"),
  }));
  const { type } = config;
  const hasMultiplePeople =
    property?.type === "person" &&
    Array.isArray(property.value) &&
    property.value.length > 1;
  const [options, setOptions] = useState<TypeOptions>(config.typeOptions);
  const [optionsChanged, setOptionsChanged] = useState(false);
  const optionsDirty =
    optionsChanged || (property && config.typeOptions !== property.typeOptions);
  const [unit, setUnit] = useState((options as { unit?: string }).unit ?? "");
  const [confirmation, setConfirmation] = useState<
    "delete" | "removeTime" | "convert" | null
  >(null);
  const [dropdownTarget, setDropdownTarget] = useState<HTMLDivElement | null>(
    null,
  );
  const originalUnit =
    (property?.typeOptions as { unit?: string } | undefined)?.unit ?? "";
  const [resuming, setResuming] = useState(false);
  const stale =
    resuming &&
    !suspended &&
    property &&
    !properties.some(
      (field) =>
        field.id === property.id &&
        field.schemaVersion === property.schemaVersion &&
        replaceEqualDeep(property.value, field.value) === property.value,
    );
  const dirty =
    name !== (property?.name ?? "") ||
    type !== (property?.type ?? "text") ||
    optionsDirty ||
    unit !== originalUnit;
  useEffect(() => {
    if (!suspended) {
      if (stale) onClose();
      setResuming(false);
      return;
    }
    if (!dirty) onClose();
    else {
      setResuming(true);
      setConfirmation(null);
      if (optionsChanged) setConfig({ type, typeOptions: options });
    }
  }, [dirty, suspended, stale, onClose, type, optionsChanged, options]);
  if (suspended || stale) return null;
  const system = isSystemPagePropertyType(type)
    ? SYSTEM_PAGE_PROPERTIES[type]
    : null;
  const trimmedName = system?.labelKey ?? name.trim();
  const duplicate = properties.some(
    (p) =>
      p.id !== property?.id &&
      (p.name.toLowerCase() === trimmedName.toLowerCase() ||
        (system !== null && p.type === type)),
  );
  const TypeIcon = getPagePropertyDescriptor(type).icon;
  const typeOption = (kind: PagePropertyType) => ({
    value: kind,
    label: t(getPagePropertyDescriptor(kind).labelKey),
  });
  const customOptions = CUSTOM_PAGE_PROPERTY_TYPES.map(typeOption);
  const systemOptions = property
    ? []
    : SYSTEM_PAGE_PROPERTY_TYPES.filter(
        (kind) => !properties.some((p) => p.type === kind),
      ).map(typeOption);

  const changeType = (next: PagePropertyType) => {
    if (!next || next === type || (property && isSystemPagePropertyType(next)))
      return;
    let nextOptions: TypeOptions;
    if (next === property?.type) nextOptions = property.typeOptions;
    else if (isSystemPagePropertyType(next)) nextOptions = {};
    else if (isSystemPagePropertyType(type))
      nextOptions = defaultTypeOptionsFor(next);
    else {
      const source =
        property && !CHOICE_TYPES.has(type)
          ? property
          : { type, typeOptions: options };
      nextOptions = typeOptionsForConversion(source, next);
    }
    setConfig({ type: next, typeOptions: nextOptions });
    setOptions(nextOptions);
    setOptionsChanged(false);
    setUnit((nextOptions as { unit?: string }).unit ?? "");
  };

  const apply = () => {
    if (!trimmedName || duplicate || saving) return;
    if (isSystemPagePropertyType(type)) {
      if (!property) onSave({ action: "create", type }, onClose);
      return;
    }
    const typeOptions: Record<string, unknown> = { ...options };
    if (type === "number") {
      if (unit.trim()) typeOptions.unit = unit.trim();
      else delete typeOptions.unit;
    }
    if (property) {
      const changes: PagePropertyChange = {
        action: "update",
        propertyId: property.id,
        expectedSchemaVersion: property.schemaVersion,
        expectedValue: property.value,
      };
      if (trimmedName !== property.name) changes.name = trimmedName;
      if (type !== property.type) changes.type = type;
      if (
        type !== property.type ||
        optionsDirty ||
        unit.trim() !== originalUnit
      ) {
        if (type === property.type) {
          for (const key of Object.keys(property.typeOptions)) {
            if (typeOptions[key] === undefined) typeOptions[key] = null;
          }
        }
        changes.typeOptions = typeOptions;
        if (type === "date" || property.type === "date")
          changes.timeZone = timeZone;
      }
      if (!changes.name && !changes.type && !changes.typeOptions)
        return onClose();
      onSave(changes, onClose);
    } else {
      onSave(
        { action: "create", name: trimmedName, type, typeOptions },
        onClose,
      );
    }
  };

  const save = () => {
    if (!trimmedName || duplicate || saving) return;
    if (
      property?.type === "date" &&
      type === "date" &&
      dateTypeOptionsOf(property.typeOptions).includeTime &&
      !dateTypeOptionsOf(options).includeTime
    ) {
      setConfirmation("removeTime");
    } else if (
      property &&
      property.type !== type &&
      !isSystemPagePropertyType(type) &&
      (type === "person" || isLossyConversion(property.type, type))
    ) {
      setConfirmation("convert");
    } else {
      apply();
    }
  };

  return (
    <Modal.Root
      opened
      onClose={onClose}
      centered
      size="sm"
      classNames={{
        content: classes.dialogContent,
        header: classes.dialogHeader,
        body: classes.dialogBody,
      }}
    >
      <Modal.Overlay />
      <Modal.Content ref={setDropdownTarget}>
        <Modal.Header>
          <Modal.Title>
            {confirmation === "delete"
              ? t("Delete property")
              : property
                ? t("Edit property")
                : t("Add property")}
          </Modal.Title>
          <Modal.CloseButton aria-label={t("Close")} />
        </Modal.Header>
        <Modal.Body>
          {confirmation === "delete" && (
            <Stack>
              <Text size="sm">
                {t("Delete {{name}} and its value from this page?", {
                  name: property.name,
                })}
              </Text>
              <Group justify="flex-end" gap="xs">
                <Button
                  variant="default"
                  size="xs"
                  onClick={() => setConfirmation(null)}
                >
                  {t("Cancel")}
                </Button>
                <Button
                  color="red"
                  size="xs"
                  loading={saving}
                  onClick={() =>
                    onSave(
                      {
                        action: "delete",
                        propertyId: property.id,
                        expectedSchemaVersion: property.schemaVersion,
                        expectedValue: property.value,
                      },
                      onClose,
                    )
                  }
                >
                  {t("Delete property")}
                </Button>
              </Group>
            </Stack>
          )}
          {confirmation === "removeTime" && (
            <RemoveTimeConfirmation
              propertyName={property.name}
              description={t("The time will be removed.")}
              loading={saving}
              onCancel={() => setConfirmation(null)}
              onConfirm={apply}
            />
          )}
          {confirmation === "convert" && (
            <PropertyChangeConfirmation
              title={t("Change type to {{label}}?", {
                label: t(getPagePropertyDescriptor(type).labelKey),
              })}
              description={t(
                "Changing the type may replace or clear the current value.",
              )}
              confirmLabel={t("Apply")}
              destructive
              loading={saving}
              onCancel={() => setConfirmation(null)}
              onConfirm={apply}
            />
          )}
          <Stack
            gap="sm"
            style={{ display: confirmation ? "none" : undefined }}
          >
            <TextInput
              label={t("Name")}
              size="sm"
              value={system ? t(system.labelKey) : name}
              readOnly={!!system}
              rightSection={system && <IconLock size={14} aria-hidden />}
              data-autofocus
              maxLength={255}
              onChange={(event) => setName(event.currentTarget.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.nativeEvent.isComposing)
                  save();
              }}
              error={duplicate && t("A property with this name already exists")}
            />
            <Select<PagePropertyType>
              label={t("Type")}
              size="sm"
              allowDeselect={false}
              value={type}
              leftSection={<TypeIcon size={16} />}
              data={
                systemOptions.length
                  ? [
                      { group: t("Custom"), items: customOptions },
                      { group: t("System"), items: systemOptions },
                    ]
                  : customOptions
              }
              comboboxProps={{
                portalProps: { target: dropdownTarget },
                shadow: "sm",
              }}
              floatingHeight="viewport"
              renderOption={({ option, checked }) => {
                const Icon = getPagePropertyDescriptor(option.value).icon;
                return (
                  <Group gap="xs" wrap="nowrap" flex={1}>
                    <Icon
                      size={16}
                      color="var(--mantine-color-dimmed)"
                      aria-hidden
                    />
                    <Text component="span" size="sm" flex={1}>
                      {option.label}
                    </Text>
                    {checked && <IconCheck size={14} aria-hidden />}
                  </Group>
                );
              }}
              onChange={changeType}
            />
            {isSystemPagePropertyType(type) ? (
              <Text size="sm" c="dimmed">
                {t(SYSTEM_PAGE_PROPERTIES[type].descriptionKey)}
              </Text>
            ) : type === "person" ? (
              <Checkbox
                size="sm"
                label={t("Allow multiple people")}
                checked={(options as PersonTypeOptions).allowMultiple === true}
                disabled={hasMultiplePeople}
                description={
                  hasMultiplePeople
                    ? t("Remove all but one person before turning this off.")
                    : undefined
                }
                onChange={(event) => {
                  setOptions({ allowMultiple: event.currentTarget.checked });
                  setOptionsChanged(true);
                }}
              />
            ) : (
              <PropertyOptions
                key={type}
                property={{
                  pageId,
                  name,
                  type,
                  typeOptions: config.typeOptions,
                }}
                onUpdate={setOptions}
                onDirtyChange={setOptionsChanged}
                onClose={onClose}
                hideButtons
                dropdownPortalTarget={dropdownTarget}
              />
            )}
            {type === "number" && (
              <TextInput
                size="xs"
                label={t("Unit")}
                value={unit}
                maxLength={64}
                onChange={(event) => setUnit(event.currentTarget.value)}
              />
            )}
            <Divider />
            <Group justify={property ? "space-between" : "flex-end"} gap="xs">
              {property && (
                <Button
                  size="xs"
                  variant="subtle"
                  color="red"
                  leftSection={<IconTrash size={14} />}
                  onClick={() => setConfirmation("delete")}
                >
                  {t("Delete")}
                </Button>
              )}
              <Group gap="xs">
                <Button variant="default" size="xs" onClick={onClose}>
                  {t("Cancel")}
                </Button>
                <Button
                  size="xs"
                  loading={saving}
                  disabled={!trimmedName || duplicate}
                  onClick={save}
                >
                  {property ? t("Save") : t("Create property")}
                </Button>
              </Group>
            </Group>
          </Stack>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}
