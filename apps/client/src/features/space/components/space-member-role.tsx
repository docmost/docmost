import { Group, Select, SelectProps, Text } from "@mantine/core";
import React from "react";
import { spaceRoleData } from "@/features/space/types/space-role-data.ts";
import { useTranslation } from "react-i18next";
import { IRoleData } from "@/lib/types.ts";
import { OptionCheck } from "@/components/ui/option-check";

const renderSelectOption: SelectProps["renderOption"] = ({
  option,
  checked,
}) => (
  <Group flex="1" gap="xs" justify="space-between">
    <div>
      <Text size="sm" fw={checked ? 500 : undefined}>
        {option.label}
      </Text>
      <Text size="xs" opacity={0.65}>
        {option["description"]}
      </Text>
    </div>{" "}
    {checked && <OptionCheck />}
  </Group>
);

interface SpaceMemberRoleProps {
  onSelect: (value: string) => void;
  defaultRole: string;
  label?: string;
}

export function SpaceMemberRole({
  onSelect,
  defaultRole,
  label,
}: SpaceMemberRoleProps) {
  const { t } = useTranslation();

  return (
    <Select
      data={spaceRoleData.map((role: IRoleData) => ({
        label: t(role.label),
        value: role.value,
        description: t(role.description),
      }))}
      defaultValue={defaultRole}
      label={label}
      onChange={onSelect}
      renderOption={renderSelectOption}
      allowDeselect={false}
      variant="filled"
    />
  );
}
