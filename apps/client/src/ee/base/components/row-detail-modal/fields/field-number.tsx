import { useEffect, useState } from "react";
import { NumberTypeOptions } from "@/ee/base/types/base.types";
import {
  formatNumber,
  sanitizeNumberInput,
} from "@/ee/base/components/cells/cell-number";
import { FieldProps, FieldShell } from "./detail-field";
import classes from "@/ee/base/styles/row-detail-modal.module.css";

const toDraft = (value: unknown) =>
  typeof value === "number" ? String(value) : "";

export function FieldNumber({
  property,
  value,
  readOnly,
  onChange,
  onEditingChange,
  initialDraft,
  onDraftChange,
}: FieldProps) {
  const typeOptions = property.typeOptions as NumberTypeOptions | undefined;
  const numValue = typeof value === "number" ? value : null;
  const [draft, setDraft] = useState(initialDraft ?? toDraft(value));
  const [focused, setFocused] = useState(initialDraft !== undefined);

  useEffect(() => {
    if (!focused) setDraft(toDraft(value));
  }, [value, focused]);

  const formatted = formatNumber(numValue, typeOptions);

  if (readOnly) {
    return (
      <FieldShell>
        <span className={classes.fieldValueText}>{formatted}</span>
      </FieldShell>
    );
  }

  const commit = () => {
    setFocused(false);
    onEditingChange?.(false);
    if (draft === toDraft(value)) return;
    const next = draft === "" ? null : Number(draft);
    if (next !== null && !Number.isFinite(next)) return;
    if (next !== numValue) onChange(next);
  };

  return (
    <FieldShell cursor="text">
      <input
        type="text"
        inputMode="decimal"
        className={classes.fieldInput}
        value={focused ? draft : formatted}
        onFocus={() => {
          if (!focused) setDraft(toDraft(value));
          setFocused(true);
          onEditingChange?.(true);
        }}
        onChange={(e) => {
          const v = e.target.value;
          if (/^[+-]?(?:\.?|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d*)?)$/.test(v)) {
            setDraft(v);
            onDraftChange?.(v);
          }
        }}
        onPaste={(e) => {
          e.preventDefault();
          const el = e.currentTarget;
          const start = el.selectionStart ?? draft.length;
          const end = el.selectionEnd ?? draft.length;
          const pasted = sanitizeNumberInput(e.clipboardData.getData("text"));
          if (!pasted) return;
          const next = draft.slice(0, start) + pasted + draft.slice(end);
          if (!Number.isFinite(Number(next))) return;
          setDraft(next);
          onDraftChange?.(next);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            e.currentTarget.blur();
          }
        }}
        aria-label={property.name}
      />
    </FieldShell>
  );
}
