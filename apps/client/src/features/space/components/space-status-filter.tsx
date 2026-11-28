import { Select } from "@mantine/core";
import { useTranslation } from "react-i18next";
import { SpaceListView } from "@/features/space/types/space.types.ts";

interface SpaceStatusFilterProps {
  status: SpaceListView;
  onChange: (status: SpaceListView) => void;
  showTrash?: boolean;
}

export default function SpaceStatusFilter({
  status,
  onChange,
  showTrash,
}: SpaceStatusFilterProps) {
  const { t } = useTranslation();

  return (
    <Select
      size="sm"
      w={170}
      aria-label={t("Status")}
      data={[
        { value: "active", label: t("Active spaces") },
        { value: "archived", label: t("Archived spaces") },
        { value: "all", label: t("All spaces") },
        ...(showTrash ? [{ value: "trash", label: t("Trash") }] : []),
      ]}
      value={status}
      onChange={(value) => {
        if (value && value !== status) onChange(value as SpaceListView);
      }}
      allowDeselect={false}
      checkIconPosition="right"
    />
  );
}
