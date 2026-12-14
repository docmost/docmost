import { useState, useCallback, useRef, useEffect } from "react";
import {
  UnstyledButton,
  TextInput,
  Button,
  Stack,
  Text,
  Group,
  ActionIcon,
  Divider,
  ScrollArea,
  Loader,
  Select,
} from "@mantine/core";
import {
  IconTrash,
  IconPencil,
  IconChevronRight,
  IconSettings,
  IconMathFunction,
} from "@tabler/icons-react";
import {
  IBaseProperty,
  BasePropertyType,
  TypeOptions,
  SelectTypeOptions,
} from "@/ee/base/types/base.types";
import { useAtom } from "jotai";
import { propertyMenuCloseRequestAtomFamily } from "@/ee/base/atoms/base-atoms";
import {
  useUpdatePropertyMutation,
  useDeletePropertyMutation,
} from "@/ee/base/queries/base-property-query";
import { cellValuesEqual } from "@/ee/base/components/cells/cell-value-equal";
import { PropertyTypePicker } from "./property-type-picker";
import { PropertyOptions } from "./property-options";
import {
  conversionWarning,
  isLossyConversion,
  NON_USER_TARGET_TYPES,
} from "./conversion-warning";
import { useTranslation } from "react-i18next";
import {
  isPropertyConverting,
  isSystemPropertyType,
  propertyTypes,
  defaultTypeOptionsFor,
} from "@/ee/base/property-types/property-type.registry";
import {
  DATE_FORMATS,
  DATE_FORMAT_LABELS,
  type DateFormat,
} from "@/ee/base/utils/date-format";
import cellClasses from "@/ee/base/styles/cells.module.css";
import classes from "@/ee/base/styles/property.module.css";

type PropertyMenuContentProps = {
  property: IBaseProperty;
  opened: boolean;
  onClose: () => void;
  onDirtyChange?: (dirty: boolean) => void;
  onEditFormula?: () => void;
  pageId: string;
  initialPanel?: "main" | "options";
};

type MenuPanel =
  | "main"
  | "rename"
  | "options"
  | "changeType"
  | "confirmTypeChange"
  | "confirmDelete"
  | "confirmDiscard"
  | "confirmDefault";

const CHOICE_TYPES = new Set<BasePropertyType>([
  "select",
  "multiSelect",
  "status",
]);

function typeOptionsForConversion(
  source: IBaseProperty,
  target: BasePropertyType,
): TypeOptions {
  if (!CHOICE_TYPES.has(source.type) || !CHOICE_TYPES.has(target)) {
    return defaultTypeOptionsFor(target);
  }
  const opts = source.typeOptions as SelectTypeOptions | undefined;
  const choices = opts?.choices ?? [];
  const choiceOrder = opts?.choiceOrder?.length
    ? opts.choiceOrder
    : choices.map((c) => c.id);
  const carried: SelectTypeOptions = { choices, choiceOrder };
  if (target === "status") {
    carried.defaultValue = choices[0]?.id ?? null;
  }
  return carried;
}

// The server fills rows without a value with a new default; checkboxes are left alone.
function setsNewDefault(
  property: IBaseProperty,
  typeOptions: Record<string, unknown>,
): boolean {
  if (property.type === "checkbox") return false;
  const next = typeOptions.defaultValue;
  if (next == null || next === "" || (Array.isArray(next) && next.length === 0)) {
    return false;
  }
  const current = (property.typeOptions as { defaultValue?: unknown } | undefined)
    ?.defaultValue;
  return !cellValuesEqual(next, current);
}

export function PropertyMenuContent({
  property,
  opened,
  onClose,
  onDirtyChange,
  onEditFormula,
  pageId,
  initialPanel,
}: PropertyMenuContentProps) {
  const { t } = useTranslation();
  const [panel, setPanel] = useState<MenuPanel>(initialPanel ?? "main");
  const [renameValue, setRenameValue] = useState(property.name);
  const renameInputRef = useRef<HTMLInputElement>(null);
  const [optionsDirty, setOptionsDirty] = useState(false);
  // Portal target for nested Select dropdowns to avoid triggering closeOnClickOutside.
  const [optionsAnchor, setOptionsAnchor] = useState<HTMLDivElement | null>(null);
  const [pendingTargetType, setPendingTargetType] = useState<BasePropertyType | null>(null);
  const [targetDateFormat, setTargetDateFormat] = useState<DateFormat | null>(null);
  const pendingActionRef = useRef<"back" | "close" | null>(null);
  const sourcePanelRef = useRef<"rename" | "options" | null>(null);
  const pendingDefaultRef = useRef<Record<string, unknown> | null>(null);
  const confirmDefaultCancelRef = useRef<HTMLButtonElement>(null);
  const [closeRequest] = useAtom(propertyMenuCloseRequestAtomFamily(pageId)) as unknown as [number];
  const closeRequestRef = useRef(closeRequest);

  const renameDirty = renameValue !== property.name;

  const updatePropertyMutation = useUpdatePropertyMutation();
  const deletePropertyMutation = useDeletePropertyMutation();

  useEffect(() => {
    if (opened) {
      setPanel(initialPanel ?? "main");
      setRenameValue(property.name);
      setOptionsDirty(false);
      setPendingTargetType(null);
      setTargetDateFormat(null);
      pendingDefaultRef.current = null;
    }
  }, [opened, property.name, initialPanel]);

  useEffect(() => {
    if (panel === "rename") {
      setTimeout(() => renameInputRef.current?.select(), 0);
    }
    if (panel === "confirmDefault") {
      confirmDefaultCancelRef.current?.focus();
    }
  }, [panel]);

  const handleOptionsDirtyChange = useCallback((dirty: boolean) => {
    setOptionsDirty(dirty);
  }, []);

  useEffect(() => {
    const dirty =
      (panel === "rename" && renameDirty) ||
      ((panel === "options" || panel === "confirmDefault") && optionsDirty);
    onDirtyChange?.(dirty);
  }, [panel, renameDirty, optionsDirty, onDirtyChange]);

  const commitRename = useCallback(() => {
    const trimmed = renameValue.trim();
    if (trimmed && trimmed !== property.name) {
      updatePropertyMutation.mutate({
        propertyId: property.id,
        pageId: property.pageId,
        name: trimmed,
      });
    }
  }, [renameValue, property, updatePropertyMutation]);

  const handleRenameAndClose = useCallback(() => {
    commitRename();
    onClose();
  }, [commitRename, onClose]);

  const requestClose = useCallback(() => {
    if (panel === "rename" && renameDirty) {
      sourcePanelRef.current = "rename";
      pendingActionRef.current = "close";
      setPanel("confirmDiscard");
    } else if ((panel === "options" || panel === "confirmDefault") && optionsDirty) {
      pendingDefaultRef.current = null;
      sourcePanelRef.current = "options";
      pendingActionRef.current = "close";
      setPanel("confirmDiscard");
    } else {
      onClose();
    }
  }, [panel, renameDirty, optionsDirty, onClose]);

  const handleRenameKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === "Enter") {
        e.preventDefault();
        handleRenameAndClose();
      }
      if (e.key === "Escape") {
        e.preventDefault();
        requestClose();
      }
    },
    [handleRenameAndClose, requestClose],
  );

  const saveOptions = useCallback(
    (typeOptions: Record<string, unknown>) => {
      updatePropertyMutation.mutate({
        propertyId: property.id,
        pageId: property.pageId,
        typeOptions,
      });
      setOptionsDirty(false);
    },
    [property, updatePropertyMutation],
  );

  const handleOptionsUpdate = useCallback(
    (typeOptions: Record<string, unknown>) => {
      if (setsNewDefault(property, typeOptions)) {
        pendingDefaultRef.current = typeOptions;
        setPanel("confirmDefault");
        return;
      }
      saveOptions(typeOptions);
    },
    [property, saveOptions],
  );

  // The editors close the menu right after saving; hold it open while the default is confirmed.
  const handleOptionsClose = useCallback(() => {
    if (pendingDefaultRef.current) return;
    onClose();
  }, [onClose]);

  const handleConfirmDefault = useCallback(() => {
    const typeOptions = pendingDefaultRef.current;
    pendingDefaultRef.current = null;
    if (typeOptions) saveOptions(typeOptions);
    onClose();
  }, [saveOptions, onClose]);

  const handleCancelDefault = useCallback(() => {
    pendingDefaultRef.current = null;
    setPanel("options");
  }, []);

  const handleTypeSelect = useCallback(
    (type: BasePropertyType) => {
      if (type === property.type) {
        onClose();
        return;
      }
      setPendingTargetType(type);
      setTargetDateFormat(null);
      setPanel("confirmTypeChange");
    },
    [property.type, onClose],
  );

  const handleApplyTypeChange = useCallback(() => {
    if (!pendingTargetType) return;
    const typeOptions = typeOptionsForConversion(property, pendingTargetType);
    updatePropertyMutation.mutate({
      propertyId: property.id,
      pageId: property.pageId,
      type: pendingTargetType,
      typeOptions:
        pendingTargetType === "date" && targetDateFormat
          ? { ...typeOptions, dateFormat: targetDateFormat }
          : typeOptions,
    });
    onClose();
  }, [pendingTargetType, targetDateFormat, property, updatePropertyMutation, onClose]);

  const handleDelete = useCallback(() => {
    deletePropertyMutation.mutate({
      propertyId: property.id,
      pageId: property.pageId,
    });
    onClose();
  }, [property, deletePropertyMutation, onClose]);

  const handleOptionsBack = useCallback(() => {
    if (optionsDirty) {
      sourcePanelRef.current = "options";
      pendingActionRef.current = "back";
      setPanel("confirmDiscard");
    } else {
      setPanel("main");
    }
  }, [optionsDirty]);

  useEffect(() => {
    if (closeRequest !== closeRequestRef.current) {
      closeRequestRef.current = closeRequest;
      if (opened) {
        requestClose();
      }
    }
  }, [closeRequest, opened, requestClose]);

  const handleConfirmDiscard = useCallback(() => {
    setOptionsDirty(false);
    setRenameValue(property.name);
    const action = pendingActionRef.current;
    pendingActionRef.current = null;
    sourcePanelRef.current = null;
    if (action === "back") {
      setPanel("main");
    } else {
      onClose();
    }
  }, [property.name, onClose]);

  const handleCancelDiscard = useCallback(() => {
    const source = sourcePanelRef.current ?? "options";
    pendingActionRef.current = null;
    sourcePanelRef.current = null;
    setPanel(source);
  }, []);

  return (
    <>
      {panel === "main" && (
        <MainPanel
          property={property}
          onRename={() => setPanel("rename")}
          onChangeType={() => setPanel("changeType")}
          onOptions={() => setPanel("options")}
          onDelete={() => setPanel("confirmDelete")}
          onEditFormula={onEditFormula}
        />
      )}
      {panel === "rename" && (
        <Stack gap="xs" p="sm">
          <Text size="xs" fw={600} c="dimmed">
            {t("Rename property")}
          </Text>
          <TextInput
            aria-label={t("Rename property")}
            ref={renameInputRef}
            size="xs"
            value={renameValue}
            onChange={(e) => setRenameValue(e.currentTarget.value)}
            onKeyDown={handleRenameKeyDown}
          />
          <Divider />
          <Group justify="flex-end" gap="xs">
            <Button variant="default" size="xs" onClick={requestClose}>
              {t("Cancel")}
            </Button>
            <Button
              size="xs"
              onClick={handleRenameAndClose}
              disabled={!renameValue.trim() || renameValue.trim() === property.name}
            >
              {t("Save")}
            </Button>
          </Group>
        </Stack>
      )}
      {panel === "changeType" && (
        <Stack gap={0} p={4}>
          <Group gap="xs" px="sm" py={6}>
            <ActionIcon
              variant="subtle"
              color="gray"
              size="xs"
              aria-label={t("Back")}
              onClick={() => setPanel("main")}
            >
              <IconChevronRight
                size={14}
                className={classes.chevronBack}
              />
            </ActionIcon>
            <Text size="xs" fw={600} c="dimmed">
              {t("Change type")}
            </Text>
          </Group>
          <ScrollArea.Autosize mah={300} scrollbarSize={6} offsetScrollbars>
            <PropertyTypePicker
              onSelect={handleTypeSelect}
              currentType={property.type}
              excludeTypes={NON_USER_TARGET_TYPES}
              showSearch
            />
          </ScrollArea.Autosize>
        </Stack>
      )}
      {panel === "confirmTypeChange" && pendingTargetType && (
        <Stack gap="xs" p="sm">
          <Text size="sm" fw={600}>
            {t("Change type to {{label}}?", {
              label: t(
                propertyTypes.find((pt) => pt.type === pendingTargetType)
                  ?.labelKey ?? pendingTargetType,
              ),
            })}
          </Text>
          <Text size="xs" c="dimmed">
            {t(conversionWarning(property.type, pendingTargetType))}
          </Text>
          {pendingTargetType === "date" && (
            <Select
              size="xs"
              label={t("Date format")}
              description={t("Also used to read dates like 03/04/2026")}
              placeholder={t(DATE_FORMAT_LABELS.medium)}
              clearable
              comboboxProps={{ withinPortal: false }}
              data={DATE_FORMATS.map((format) => ({
                value: format,
                label: t(DATE_FORMAT_LABELS[format]),
              }))}
              value={targetDateFormat}
              onChange={(value) => setTargetDateFormat(value as DateFormat | null)}
            />
          )}
          <Group gap="xs" justify="flex-end">
            <Button
              variant="default"
              size="xs"
              onClick={() => setPanel("main")}
            >
              {t("Cancel")}
            </Button>
            <Button
              size="xs"
              color={
                isLossyConversion(property.type, pendingTargetType)
                  ? "red"
                  : undefined
              }
              onClick={handleApplyTypeChange}
            >
              {t("Apply")}
            </Button>
          </Group>
        </Stack>
      )}
      {(panel === "options" ||
        panel === "confirmDiscard" ||
        panel === "confirmDefault") && (
        <Stack
          ref={setOptionsAnchor}
          gap="xs"
          p="sm"
          style={panel !== "options" ? { display: "none" } : undefined}
        >
          <Group gap="xs">
            <ActionIcon
              variant="subtle"
              color="gray"
              size="xs"
              aria-label={t("Back")}
              onClick={handleOptionsBack}
            >
              <IconChevronRight
                size={14}
                className={classes.chevronBack}
              />
            </ActionIcon>
            <Text size="xs" fw={600} c="dimmed">
              {t("Property options")}
            </Text>
          </Group>
          <ScrollArea.Autosize mah={400} scrollbarSize={6} offsetScrollbars>
            <PropertyOptions
              property={property}
              onUpdate={handleOptionsUpdate}
              onClose={handleOptionsClose}
              onDirtyChange={handleOptionsDirtyChange}
              dropdownPortalTarget={optionsAnchor}
            />
          </ScrollArea.Autosize>
        </Stack>
      )}
      {panel === "confirmDelete" && (
        <Stack gap="xs" p="sm">
          <Text size="sm" fw={600}>
            {t("Delete property")}
          </Text>
          <Text size="xs" c="dimmed">
            {t("Are you sure you want to delete")} <b>{property.name}</b>?{" "}
            {t("All data in this column will be lost.")}
          </Text>
          <Group gap="xs" justify="flex-end">
            <Button
              variant="default"
              size="xs"
              onClick={() => setPanel("main")}
            >
              {t("Cancel")}
            </Button>
            <Button
              color="red"
              size="xs"
              onClick={handleDelete}
            >
              {t("Delete")}
            </Button>
          </Group>
        </Stack>
      )}
      {panel === "confirmDiscard" && (
        <Stack gap="xs" p="sm">
          <Text size="sm" fw={600}>
            {t("Unsaved changes")}
          </Text>
          <Text size="xs" c="dimmed">
            {t("You have unsaved changes. Do you want to discard them?")}
          </Text>
          <Group gap="xs" justify="flex-end">
            <Button
              variant="default"
              size="xs"
              onClick={handleCancelDiscard}
            >
              {t("Keep editing")}
            </Button>
            <Button
              color="red"
              size="xs"
              onClick={handleConfirmDiscard}
            >
              {t("Discard")}
            </Button>
          </Group>
        </Stack>
      )}
      {panel === "confirmDefault" && (
        <Stack gap="xs" p="sm">
          <Text size="sm" fw={600}>
            {t("Change default value?")}
          </Text>
          <Text size="xs" c="dimmed">
            {t(
              "Rows without a value will get the new default. Rows that already have one won't change.",
            )}
          </Text>
          <Group gap="xs" justify="flex-end">
            <Button
              ref={confirmDefaultCancelRef}
              variant="default"
              size="xs"
              onClick={handleCancelDefault}
            >
              {t("Cancel")}
            </Button>
            <Button size="xs" onClick={handleConfirmDefault}>
              {t("Change default")}
            </Button>
          </Group>
        </Stack>
      )}
    </>
  );
}

PropertyMenuContent.displayName = "PropertyMenuContent";

export function MenuItem({
  icon,
  label,
  rightIcon,
  color,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  rightIcon?: React.ReactNode;
  color?: string;
  onClick: () => void;
}) {
  return (
    <UnstyledButton
      className={cellClasses.menuItem}
      onClick={onClick}
      style={{ color: color ? `var(--mantine-color-${color}-6)` : undefined }}
    >
      <Group gap={8} wrap="nowrap" style={{ flex: 1 }}>
        {icon}
        <Text size="sm">{label}</Text>
      </Group>
      {rightIcon}
    </UnstyledButton>
  );
}

function MainPanel({
  property,
  onRename,
  onChangeType,
  onOptions,
  onDelete,
  onEditFormula,
}: {
  property: IBaseProperty;
  onRename: () => void;
  onChangeType: () => void;
  onOptions: () => void;
  onDelete: () => void;
  onEditFormula?: () => void;
}) {
  const { t } = useTranslation();

  const isSystem = isSystemPropertyType(property.type);
  const isPending = isPropertyConverting(property);

  const hasOptions =
    !isSystem &&
    !isPending &&
    (property.type === "select" ||
      property.type === "multiSelect" ||
      property.type === "status" ||
      property.type === "number" ||
      property.type === "date" ||
      property.type === "text" ||
      property.type === "longText" ||
      property.type === "checkbox" ||
      property.type === "url" ||
      property.type === "email" ||
      property.type === "relation");

  const typeDef = propertyTypes.find((pt) => pt.type === property.type);
  const TypeIcon = typeDef?.icon;

  return (
    <Stack gap={0} p={4}>
      <MenuItem
        icon={<IconPencil size={14} />}
        label={t("Rename")}
        onClick={onRename}
      />
      {property.type === "formula" && !isPending && onEditFormula && (
        <MenuItem
          icon={<IconMathFunction size={14} />}
          label={t("Edit formula")}
          onClick={onEditFormula}
        />
      )}
      {isPending && (
        <Group gap={8} px="sm" py={8}>
          <Loader size={12} />
          <Text size="sm" c="dimmed">
            {t("Converting…")}
          </Text>
        </Group>
      )}
      {!isSystem && !isPending && !property.isPrimary && property.type !== "relation" && (
        <UnstyledButton
          className={cellClasses.menuItem}
          onClick={onChangeType}
        >
          <Group gap={8} wrap="nowrap" style={{ flex: 1 }}>
            {TypeIcon ? <TypeIcon size={14} /> : null}
            <Text size="sm">
              {typeDef ? t(typeDef.labelKey) : property.type}
            </Text>
          </Group>
          <IconChevronRight size={14} />
        </UnstyledButton>
      )}
      {hasOptions && (
        <MenuItem
          icon={<IconSettings size={14} />}
          label={t("Options")}
          rightIcon={<IconChevronRight size={14} />}
          onClick={onOptions}
        />
      )}
      {!property.isPrimary && !isPending && (
        <>
          <Divider my={4} />
          <MenuItem
            icon={<IconTrash size={14} />}
            label={t("Delete property")}
            color="red"
            onClick={onDelete}
          />
        </>
      )}
    </Stack>
  );
}

