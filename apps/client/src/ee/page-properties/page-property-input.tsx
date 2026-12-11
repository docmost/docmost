import { useLayoutEffect, useRef, useState } from "react";
import { Button, Checkbox, Popover, Stack, Textarea } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { ChoicePicker } from "@/ee/base/components/cells/choice-picker";
import { DateValuePicker } from "@/ee/base/components/date-picker/date-value-picker";
import { FieldText } from "@/ee/base/components/row-detail-modal/fields/field-text";
import { FieldLongText } from "@/ee/base/components/row-detail-modal/fields/field-long-text";
import { FieldNumber } from "@/ee/base/components/row-detail-modal/fields/field-number";
import { useDateCellDisplay } from "@/ee/base/hooks/use-date-cell-display";
import { dateTypeOptionsOf } from "@/ee/base/utils/date-format";
import type {
  CustomPageProperty,
  PagePropertyValueEdit,
  SavePagePropertyChoices,
} from "./page-property.types";
import { PagePropertyValue } from "./page-property-value";
import classes from "./page-properties.module.css";

type Props = {
  property: CustomPageProperty;
  onChange: (edit: PagePropertyValueEdit) => Promise<boolean>;
  onSaveChoices: SavePagePropertyChoices;
};

function PageDatePicker({
  property,
  onChange,
}: {
  property: CustomPageProperty;
  onChange: (value: unknown) => void;
}) {
  const { kind, cell } = useDateCellDisplay(property, property.value);
  const { dateFormat, timeFormat } = dateTypeOptionsOf(property.typeOptions);
  return (
    <DateValuePicker
      kind={kind}
      value={cell}
      onChange={onChange}
      dateFormat={dateFormat}
      timeFormat={timeFormat}
    />
  );
}

function PageChoicePicker({
  property,
  onChange,
  onSaveChoices,
  onClose,
}: Props & { onClose: () => void }) {
  // Bind the revision to the options displayed when the picker opened.
  const [definition, setDefinition] = useState(property);
  const choiceVersion = useRef(property.schemaVersion);
  const { value } = property;
  const ids: string[] = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? [value]
      : [];
  const multiple = definition.type === "multiSelect";
  return (
    <ChoicePicker
      property={definition}
      selectedIds={ids}
      multiple={multiple}
      allowCreate={definition.type !== "status"}
      grouped={definition.type === "status"}
      onSaveChoices={async (options) => {
        const saved = await onSaveChoices(options, choiceVersion.current);
        choiceVersion.current = saved.schemaVersion;
        setDefinition(saved);
      }}
      onEscape={onClose}
      onToggle={(choice) => {
        if (multiple) {
          onChange({
            expectedSchemaVersions: { [property.id]: choiceVersion.current },
            selectionChanges: {
              [property.id]: { [choice.id]: !ids.includes(choice.id) },
            },
          });
        } else {
          onChange({
            expectedSchemaVersions: { [property.id]: choiceVersion.current },
            values: { [property.id]: ids[0] === choice.id ? null : choice.id },
            expectedValues: { [property.id]: property.value },
          });
          onClose();
        }
      }}
    />
  );
}

export function PagePropertyInput({
  property,
  onChange,
  onSaveChoices,
}: Props) {
  const { t } = useTranslation();
  const [editing, setEditing] = useState(false);
  const inputRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { type, value } = property;
  const [draftBase, setDraftBase] = useState({
    value,
    version: property.schemaVersion,
  });
  const lastSave = useRef(0);
  const [unsavedText, setUnsavedText] = useState<string | null>(null);
  const replace = (next: unknown, previous: unknown, version: number) =>
    onChange({
      expectedSchemaVersions: { [property.id]: version },
      values: { [property.id]: next },
      expectedValues: { [property.id]: previous },
    });
  const saveDraft = (next: unknown) => {
    const previous = draftBase.value;
    setDraftBase({ ...draftBase, value: next });
    const sequence = ++lastSave.current;
    void replace(next, previous, draftBase.version).then((saved) => {
      if (sequence !== lastSave.current) return;
      if (saved) setUnsavedText(null);
      else if (typeof next === "string" || typeof next === "number")
        setUnsavedText(String(next));
    });
  };
  const label = t("Edit value for {{name}}", { name: property.name });
  useLayoutEffect(() => {
    if (editing)
      inputRef.current?.querySelector<HTMLElement>("input, textarea")?.focus();
  }, [editing]);

  if (type === "checkbox") {
    return (
      <Checkbox
        size="xs"
        aria-label={label}
        checked={value === true}
        onChange={(event) =>
          replace(event.currentTarget.checked, value, property.schemaVersion)
        }
      />
    );
  }
  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      className={classes.valueButton}
      aria-label={label}
      onClick={() => {
        setDraftBase({ value, version: property.schemaVersion });
        setEditing((current) => !current);
      }}
    >
      <PagePropertyValue property={property} />
    </button>
  );
  if (
    type === "select" ||
    type === "status" ||
    type === "multiSelect" ||
    type === "date"
  ) {
    return (
      <Popover
        opened={editing}
        onChange={setEditing}
        position="bottom-start"
        shadow="md"
        width={type === "date" ? "auto" : 260}
        trapFocus
        returnFocus
        withinPortal
        preventPositionChangeWhenVisible={false}
      >
        <Popover.Target>{trigger}</Popover.Target>
        <Popover.Dropdown p={type === "date" ? 0 : 4}>
          {editing &&
            (type === "date" ? (
              <PageDatePicker
                property={{ ...property, value: draftBase.value }}
                onChange={saveDraft}
              />
            ) : (
              <PageChoicePicker
                property={property}
                onChange={onChange}
                onSaveChoices={onSaveChoices}
                onClose={() => setEditing(false)}
              />
            ))}
        </Popover.Dropdown>
      </Popover>
    );
  }
  if (!editing)
    return (
      <>
        {trigger}
        {unsavedText !== null && (
          <Popover position="bottom-start" shadow="md" width={280} withinPortal>
            <Popover.Target>
              <Button variant="subtle" color="orange" size="compact-xs">
                {t("Unsaved edit")}
              </Button>
            </Popover.Target>
            <Popover.Dropdown>
              <Stack gap="xs">
                <Textarea
                  label={t("Your unsaved value")}
                  readOnly
                  value={unsavedText}
                  onFocus={(event) => event.currentTarget.select()}
                  rows={3}
                />
                <Button
                  variant="subtle"
                  size="xs"
                  onClick={() => setUnsavedText(null)}
                >
                  {t("Dismiss")}
                </Button>
              </Stack>
            </Popover.Dropdown>
          </Popover>
        )}
      </>
    );
  const Field =
    type === "number"
      ? FieldNumber
      : type === "longText"
        ? FieldLongText
        : FieldText;
  return (
    <div
      ref={inputRef}
      className={classes.inlineEditor}
      onKeyDownCapture={(event) => {
        if (
          event.key === "Escape" ||
          (event.key === "Enter" &&
            (type !== "longText" || event.ctrlKey || event.metaKey))
        ) {
          requestAnimationFrame(() => triggerRef.current?.focus());
        }
      }}
    >
      <Field
        property={property}
        value={draftBase.value}
        readOnly={false}
        rowId={property.pageId}
        onChange={(next) => saveDraft(next === "" ? null : next)}
        onEditingChange={(focused) => {
          if (!focused) setEditing(false);
        }}
      />
    </div>
  );
}
