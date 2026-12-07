import { forwardRef } from "react";
import { Textarea } from "@mantine/core";
import { useTranslation } from "react-i18next";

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
        styles={{
          input: {
            fontFamily:
              "ui-monospace, SFMono-Regular, Menlo, 'JetBrains Mono', monospace",
            fontSize: 13,
            lineHeight: 1.65,
            backgroundColor: "var(--mantine-color-gray-0)",
            borderColor: hasError
              ? "var(--mantine-color-red-6)"
              : "var(--mantine-primary-color-6)",
            borderWidth: 1.5,
            boxShadow: hasError
              ? "0 0 0 3px var(--mantine-color-red-1)"
              : "0 0 0 3px var(--mantine-primary-color-1)",
          },
        }}
      />
    );
  },
);
