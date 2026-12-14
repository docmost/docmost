import { ActionIcon, Group, Menu, Paper, Text, UnstyledButton } from "@mantine/core";
import {
  IconAt,
  IconChevronLeft,
  IconChevronRight,
  IconDots,
  IconReplace,
  IconTrash,
} from "@tabler/icons-react";
import type { KeyboardEventHandler, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import classes from "./file-embed.module.css";

type FileBlockMenuProps = {
  mention: () => void;
  remove: () => void;
  choose?: () => void;
  chooseLabel?: string;
};

export function FileBlockMenu({ mention, remove, choose, chooseLabel }: FileBlockMenuProps) {
  const { t } = useTranslation();
  return (
    <Menu position="bottom-end">
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" aria-label={t("Block options")}>
          <IconDots size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>
        {choose && (
          <Menu.Item leftSection={<IconReplace size={16} />} onClick={choose}>
            {chooseLabel ?? t("Choose files or folders")}
          </Menu.Item>
        )}
        <Menu.Item leftSection={<IconAt size={16} />} onClick={mention}>
          {t("Convert to mention")}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item leftSection={<IconTrash size={16} />} color="red" onClick={remove}>
          {t("Delete")}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

type FilePlaceholderProps = { icon: ReactNode; label: string; onChoose?: () => void };

export function FilePlaceholder({ icon, label, onChoose }: FilePlaceholderProps) {
  const { t } = useTranslation();
  return (
    <UnstyledButton disabled={!onChoose} className={classes.placeholder} onClick={onChoose}>
      <Group component="span" justify="center" gap="xs">
        {icon}
        <Text component="span" size="sm" c="dimmed">
          {onChoose ? label : t("No file selected")}
        </Text>
      </Group>
    </UnstyledButton>
  );
}

type FilePagerProps = {
  index: number;
  count: number;
  previous?: () => void;
  next?: () => void;
  previousLabel?: string;
  nextLabel?: string;
};

export function FilePager({ index, count, previous, next, previousLabel, nextLabel }: FilePagerProps) {
  const { t } = useTranslation();
  return (
    <Group gap={4} wrap="nowrap">
      <ActionIcon
        variant="subtle"
        color="gray"
        aria-label={previousLabel ?? t("Previous file")}
        disabled={!previous}
        onClick={previous}
      >
        <IconChevronLeft size={16} />
      </ActionIcon>
      <Text component="span" size="xs" c="dimmed" aria-live="polite" className={classes.count}>
        {index + 1} / {count}
      </Text>
      <ActionIcon
        variant="subtle"
        color="gray"
        aria-label={nextLabel ?? t("Next file")}
        disabled={!next}
        onClick={next}
      >
        <IconChevronRight size={16} />
      </ActionIcon>
    </Group>
  );
}

type FileEmbedProps = {
  app: string;
  icon: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  pager?: ReactNode;
  shortcuts?: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLDivElement>;
};

export function FileEmbed({ app, icon, children, actions, pager, shortcuts, onKeyDown }: FileEmbedProps) {
  return (
    <Paper withBorder className={classes.frame} tabIndex={onKeyDown ? 0 : undefined} onKeyDown={onKeyDown}>
      {children}
      <div className={classes.footer}>
        <Group gap={6} wrap="nowrap" className={classes.app}>
          {icon}
          <Text component="span" size="xs" c="dimmed" truncate>
            {app}
          </Text>
        </Group>
        {shortcuts}
        <Group gap={4} wrap="nowrap">
          {pager}
          {actions}
        </Group>
      </div>
    </Paper>
  );
}
