import { ActionIcon, Group, Menu, Skeleton, Stack, Text, UnstyledButton } from "@mantine/core";
import { IconChevronRight, IconDots } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import classes from "./file-picker.module.css";

export function FileListSkeleton() {
  return (
    <Stack p="sm" gap="sm" aria-busy="true">
      {[68, 46, 58].map((width) => (
        <Group key={width} gap="sm" wrap="nowrap">
          <Skeleton height={22} width={22} radius="sm" />
          <Skeleton height={10} width={width + "%"} />
        </Group>
      ))}
    </Stack>
  );
}

export function FolderPath({ names, onNavigate }: { names: string[]; onNavigate: (index: number) => void }) {
  const { t } = useTranslation();
  const collapsed = names.length > 4;
  return (
    <nav className={classes.crumbs} aria-label={t("Folder path")}>
      {names.map((name, index) => {
        if (collapsed && index > 1 && index < names.length - 2) return null;
        const current = index === names.length - 1;
        return (
          <span key={index} className={classes.crumb}>
            {index > 0 && <IconChevronRight size={14} aria-hidden />}
            {collapsed && index === 1 ? (
              <Menu position="bottom-start">
                <Menu.Target>
                  <ActionIcon variant="subtle" color="gray" size="sm" aria-label={t("Parent folders")}>
                    <IconDots size={16} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  {names.slice(1, -2).map((ancestor, i) => (
                    <Menu.Item key={i} onClick={() => onNavigate(i + 1)}>
                      {ancestor}
                    </Menu.Item>
                  ))}
                </Menu.Dropdown>
              </Menu>
            ) : current ? (
              <Text size="sm" fw={500} component="span" aria-current="location" title={name} truncate>
                {name}
              </Text>
            ) : (
              <UnstyledButton title={name} className={classes.ancestor} onClick={() => onNavigate(index)}>
                {name}
              </UnstyledButton>
            )}
          </span>
        );
      })}
    </nav>
  );
}
