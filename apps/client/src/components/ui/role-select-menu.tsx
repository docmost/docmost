import React, { forwardRef } from "react";
import { IconChevronDown } from "@tabler/icons-react";
import { Text, Menu, Button } from "@mantine/core";
import { IRoleData } from "@/lib/types.ts";
import { useTranslation } from "react-i18next";
import { OptionCheck } from "@/components/ui/option-check";

interface RoleButtonProps extends React.ComponentPropsWithoutRef<"button"> {
  name: string;
}

const RoleButton = forwardRef<HTMLButtonElement, RoleButtonProps>(
  ({ name, ...others }: RoleButtonProps, ref) => (
    <Button
      variant="default"
      ref={ref}
      style={{
        border: "none",
        boxShadow: "none",
      }}
      rightSection={<IconChevronDown size="1rem" />}
      {...others}
    >
      {name}
    </Button>
  ),
);

interface RoleMenuProps {
  roles: IRoleData[];
  roleName: string;
  onChange?: (value: string) => void;
  disabled?: boolean;
}

export default function RoleSelectMenu({
  roles,
  roleName,
  onChange,
  disabled,
}: RoleMenuProps) {
  const { t } = useTranslation();

  return (
    <Menu withArrow>
      <Menu.Target>
        <RoleButton name={t(roleName)} disabled={disabled} />
      </Menu.Target>

      <Menu.Dropdown>
        {roles?.map((item) => (
          <Menu.Item
            onClick={() => onChange && onChange(item.value)}
            key={item.value}
            rightSection={item.label === roleName ? <OptionCheck /> : null}
          >
            <div>
              <Text size="sm" fw={item.label === roleName ? 500 : undefined}>
                {t(item.label)}
              </Text>
              <Text size="xs" opacity={0.65}>
                {t(item.description)}
              </Text>
            </div>
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}
