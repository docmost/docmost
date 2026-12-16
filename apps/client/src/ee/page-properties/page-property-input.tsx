import { useLayoutEffect, useRef, useState } from "react";
import { Button, Checkbox, Popover, Stack, Textarea } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { ChoicePicker } from "@/ee/base/components/cells/choice-picker";
import { PersonPicker } from "@/ee/base/components/cells/person-picker";
import type { PersonTypeOptions } from "@/ee/base/types/base.types";
import { DateValuePicker } from "@/ee/base/components/date-picker/date-value-picker";
import { FieldText } from "@/ee/base/components/row-detail-modal/fields/field-text";
import { FieldLongText } from "@/ee/base/components/row-detail-modal/fields/field-long-text";
import { FieldNumber } from "@/ee/base/components/row-detail-modal/fields/field-number";
import { useDateCellDisplay } from "@/ee/base/hooks/use-date-cell-display";
import { dateTypeOptionsOf } from "@/ee/base/utils/date-format";
import type {
  CustomPageProperty,
  PageProperty,
  PagePropertyValueEdit,
  SavePagePropertyChoices,
} from "./page-property.types";
import { PagePropertyValue } from "./page-property-value";
import { pagePropertyPeople } from "./page-property-value.utils";
import classes from "./page-properties.module.css";

type EditSession = {
  value: unknown;
  version: number;
  queue: Promise<void>;
  pending: number;
};

export type PropertyDrafts = Map<
  string,
  { text: string; session: EditSession }
>;

type Props = {
  property: CustomPageProperty;
  onChange: (edit: PagePropertyValueEdit) => Promise<PageProperty | undefined>;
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

function PagePersonPicker({
  property,
  onChange,
  onClose,
}: Pick<Props, "property" | "onChange"> & { onClose: () => void }) {
  const { t } = useTranslation();
  const { id, schemaVersion, value, typeOptions } = property;
  const multiple = (typeOptions as PersonTypeOptions).allowMultiple === true;
  return (
    <PersonPicker
      multiple={multiple}
      selected={pagePropertyPeople(property, t("Unknown"))}
      onEscape={onClose}
      onToggle={(person, selected) => {
        const edit = {
          expectedSchemaVersions: { [id]: schemaVersion },
          pickedPerson: selected ? person : undefined,
        };
        if (multiple) {
          onChange({
            ...edit,
            selectionChanges: { [id]: { [person.id]: selected } },
          });
        } else {
          onChange({
            ...edit,
            values: { [id]: selected ? person.id : null },
            expectedValues: { [id]: value },
          });
          onClose();
        }
      }}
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
  drafts,
}: Props & { drafts: PropertyDrafts }) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { type, value, id, schemaVersion } = property;
  const [initial] = useState(() => drafts.get(id));
  const [restored, setRestored] = useState(() =>
    initial?.session.version === schemaVersion &&
    initial.session.value === value
      ? initial
      : undefined,
  );
  const [editing, setEditing] = useState(!!restored);
  const [draftValue, setDraftValue] = useState(value);
  const sessionRef = useRef<EditSession>(restored?.session);
  const [unsavedText, setUnsavedText] = useState<string | null>(
    restored ? null : (initial?.text ?? null),
  );
  const replace = (next: unknown, previous: unknown, version: number) =>
    onChange({
      expectedSchemaVersions: { [property.id]: version },
      values: { [property.id]: next },
      expectedValues: { [property.id]: previous },
    });
  const saveDraft = (next: unknown) => {
    const session = sessionRef.current;
    const draft = drafts.get(id);
    // The displayed draft may run ahead of the last acknowledged save. Build
    // each precondition only once the preceding request has settled.
    setDraftValue(next);
    session.pending++;
    session.queue = session.queue.then(async () => {
      const saved = await replace(next, session.value, session.version);
      session.pending--;
      if (saved) session.value = saved.value;
      if (draft && draft !== drafts.get(id)) return;
      if (saved) drafts.delete(id);
      if (session !== sessionRef.current) return;
      setDraftValue(session.value);
      setUnsavedText(saved ? null : (draft?.text ?? null));
    });
  };
  const label = t("Edit value for {{name}}", { name: property.name });
  useLayoutEffect(() => {
    if (editing)
      inputRef.current?.querySelector<HTMLElement>("input, textarea")?.focus();
  }, [editing]);

  const recovery = unsavedText !== null && (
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
            onClick={() => {
              drafts.delete(id);
              setUnsavedText(null);
            }}
          >
            {t("Dismiss")}
          </Button>
        </Stack>
      </Popover.Dropdown>
    </Popover>
  );
  if (type === "checkbox") {
    return (
      <>
        <Checkbox
          size="xs"
          aria-label={label}
          checked={value === true}
          onChange={(event) =>
            replace(event.currentTarget.checked, value, property.schemaVersion)
          }
        />
        {recovery}
      </>
    );
  }
  const trigger = (
    <button
      ref={triggerRef}
      type="button"
      className={classes.valueButton}
      aria-label={label}
      onClick={() => {
        setRestored(undefined);
        sessionRef.current = {
          value,
          version: schemaVersion,
          queue: Promise.resolve(),
          pending: 0,
        };
        setDraftValue(value);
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
    type === "person" ||
    type === "date"
  ) {
    return (
      <>
        <Popover
          opened={editing}
          onChange={setEditing}
          position="bottom-start"
          shadow="md"
          width={type === "date" ? "auto" : type === "person" ? 300 : 260}
          trapFocus
          returnFocus
          withinPortal
          preventPositionChangeWhenVisible={false}
        >
          <Popover.Target>{trigger}</Popover.Target>
          <Popover.Dropdown p={type === "date" || type === "person" ? 0 : 4}>
            {editing &&
              (type === "date" ? (
                <PageDatePicker
                  property={{ ...property, value: draftValue }}
                  onChange={saveDraft}
                />
              ) : type === "person" ? (
                <PagePersonPicker
                  property={property}
                  onChange={onChange}
                  onClose={() => setEditing(false)}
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
        {recovery}
      </>
    );
  }
  if (!editing)
    return (
      <>
        {trigger}
        {recovery}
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
        value={draftValue}
        maxLength={type === "url" ? 2048 : type === "email" ? 320 : 1000}
        initialDraft={restored?.text}
        onDraftChange={(text) => {
          drafts.set(id, { text, session: sessionRef.current });
        }}
        readOnly={false}
        rowId={property.pageId}
        onChange={(next) => saveDraft(next === "" ? null : next)}
        onEditingChange={(focused) => {
          if (!focused) {
            const draft = drafts.get(id);
            // An optimistic value can still fail after blur.
            if (
              draft &&
              !draft.session.pending &&
              draft.text === String(draft.session.value ?? "")
            )
              drafts.delete(id);
            setEditing(false);
          }
        }}
      />
    </div>
  );
}
