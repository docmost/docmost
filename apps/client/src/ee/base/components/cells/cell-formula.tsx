import { Badge, Tooltip } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { IconCopy } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import {
  resultTypeOfProperty,
  type FormulaResultType,
} from "@docmost/base-formula/client";
import {
  IBaseProperty,
  NumberTypeOptions,
  isFormulaErrorCell,
} from "@/ee/base/types/base.types";
import { useDateCellDisplay } from "@/ee/base/hooks/use-date-cell-display";
import { useClipboard } from "@/hooks/use-clipboard";
import { CellText } from "./cell-text";
import { CellNumber, formatNumber } from "./cell-number";
import { CellCheckbox } from "./cell-checkbox";
import { CellDate } from "./cell-date";
import gridClasses from "@/ee/base/styles/grid.module.css";

type Props = {
  value: unknown;
  property: IBaseProperty;
  rowId: string;
  isEditing: boolean;
  onCommit: (value: unknown) => void;
  onValueChange: (value: unknown) => void;
  onCancel: () => void;
};

export function CellFormula(props: Props) {
  const { value, property } = props;
  if (isFormulaErrorCell(value)) {
    return (
      <Tooltip label={`${value.__err}: ${value.msg}`}>
        <Badge color="red" variant="light" size="sm">
          #ERROR
        </Badge>
      </Tooltip>
    );
  }
  const opts = (property.typeOptions ?? {}) as { resultType?: string };
  const resultType = opts.resultType ?? "null";
  const readOnlyProps = { ...props, isEditing: false };
  if (resultType === "number") return <CellNumber {...readOnlyProps} />;
  if (resultType === "boolean") return <CellCheckbox {...readOnlyProps} />;
  if (resultType === "date" || resultType === "datetime") return <CellDate {...readOnlyProps} />;
  return <CellText {...readOnlyProps} />;
}

type FormulaCellCopyButtonProps = {
  value: unknown;
  property: IBaseProperty;
  rowNumber: number;
};

export function FormulaCellCopyButton({
  value,
  property,
  rowNumber,
}: FormulaCellCopyButtonProps) {
  const { t } = useTranslation();
  const clipboard = useClipboard({ timeout: 500 });
  const { text: dateText } = useDateCellDisplay(property, value);
  const resultType = resultTypeOfProperty(property.type, property.typeOptions);
  const text = formulaDisplayText(value, property, resultType, dateText);
  if (!text) return null;

  const handleCopy = () => {
    clipboard.copy(text);
    notifications.show({ message: t("Copied") });
  };

  return (
    <span
      className={clsx(
        gridClasses.cellCopyAnchor,
        resultType === "number" && gridClasses.cellCopyAnchorStart,
      )}
    >
      <Tooltip label={t("Copy")} position="bottom" openDelay={400}>
        <button
          type="button"
          tabIndex={-1}
          className={gridClasses.cellCopyButton}
          onClick={handleCopy}
          onDoubleClick={(e) => e.stopPropagation()}
          aria-label={t("Copy {{name}} in row {{number}}", {
            name: property.name,
            number: rowNumber,
          })}
        >
          <IconCopy size={13} />
        </button>
      </Tooltip>
    </span>
  );
}

function formulaDisplayText(
  value: unknown,
  property: IBaseProperty,
  resultType: FormulaResultType,
  dateText: string,
): string {
  if (isFormulaErrorCell(value)) return "";
  switch (resultType) {
    case "number":
      return typeof value === "number"
        ? formatNumber(value, property.typeOptions as NumberTypeOptions)
        : "";
    case "date":
    case "datetime":
      return dateText;
    case "boolean":
      return "";
    default:
      return typeof value === "string" ? value : "";
  }
}
