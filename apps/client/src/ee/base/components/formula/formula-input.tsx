import { forwardRef } from "react";
import { Textarea } from "@mantine/core";
import { useTranslation } from "react-i18next";
import cx from "clsx";
import classes from "@/ee/base/styles/formula.module.css";

type Props = {
  value: string;
  onChange: (v: string) => void;
  hasError?: boolean;
};

export const FormulaInput = forwardRef<HTMLTextAreaElement, Props>(
  function FormulaInput({ value, onChange, hasError }, ref) {
    const { t } = useTranslation();
    return (
      <Textarea
        ref={ref}
        aria-label={t("Formula")}
        autosize
        minRows={3}
        maxRows={8}
        value={value}
        onChange={(e) => onChange(e.currentTarget.value)}
        placeholder='prop("Price") * prop("Qty")'
        classNames={{ input: cx(classes.formulaInput, hasError && classes.formulaInputError) }}
        styles={{
          input: {
            fontFamily:
              "ui-monospace, SFMono-Regular, Menlo, 'JetBrains Mono', monospace",
            fontSize: 13,
            lineHeight: 1.65,
          },
        }}
      />
    );
  },
);
