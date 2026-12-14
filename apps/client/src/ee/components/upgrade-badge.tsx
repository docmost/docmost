import type { BadgeProps } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { Tag } from "@/components/ui/tag";

type UpgradeBadgeProps = {
  label?: string;
} & Pick<BadgeProps, "mt" | "ml">;

export function UpgradeBadge({ label, mt, ml }: UpgradeBadgeProps) {
  const { t } = useTranslation();

  return (
    <Tag mt={mt} ml={ml}>
      {label ?? t("Upgrade")}
    </Tag>
  );
}
