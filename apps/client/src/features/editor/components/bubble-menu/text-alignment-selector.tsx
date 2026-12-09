import React, { Dispatch, FC, SetStateAction } from "react";
import {
  IconAlignCenter,
  IconAlignJustified,
  IconAlignLeft,
  IconAlignRight,
  IconChevronDown,
} from "@tabler/icons-react";
import { Menu, Button, Tooltip, rem } from "@mantine/core";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { useTranslation } from "react-i18next";
import { isEditorReady } from "@docmost/editor-ext";
import { OptionCheck } from "@/components/ui/option-check";
import classes from "./bubble-menu.module.css";

interface TextAlignmentProps {
  editor: Editor | null;
  isOpen: boolean;
  setIsOpen: Dispatch<SetStateAction<boolean>>;
  disabled?: boolean;
  tooltipWithinPortal?: boolean;
}

export interface BubbleMenuItem {
  name: string;
  icon: React.ElementType;
  command: () => void;
  isActive: () => boolean;
}

export const TextAlignmentSelector: FC<TextAlignmentProps> = ({
  editor,
  isOpen,
  setIsOpen,
  disabled,
  tooltipWithinPortal = false,
}) => {
  const { t } = useTranslation();

  const editorState = useEditorState({
    editor,
    selector: (ctx) => {
      if (!ctx.editor) {
        return null;
      }

      return {
        isAlignLeft: ctx.editor.isActive({ textAlign: "left" }),
        isAlignCenter: ctx.editor.isActive({ textAlign: "center" }),
        isAlignRight: ctx.editor.isActive({ textAlign: "right" }),
        isAlignJustify: ctx.editor.isActive({ textAlign: "justify" }),
      };
    },
  });

  const items: BubbleMenuItem[] = [
    {
      name: "Align left",
      isActive: () => editorState?.isAlignLeft,
      command: () => editor.chain().focus().setTextAlign("left").run(),
      icon: IconAlignLeft,
    },
    {
      name: "Align center",
      isActive: () => editorState?.isAlignCenter,
      command: () => editor.chain().focus().setTextAlign("center").run(),
      icon: IconAlignCenter,
    },
    {
      name: "Align right",
      isActive: () => editorState?.isAlignRight,
      command: () => editor.chain().focus().setTextAlign("right").run(),
      icon: IconAlignRight,
    },
    {
      name: "Justify",
      isActive: () => editorState?.isAlignJustify,
      command: () => editor.chain().focus().setTextAlign("justify").run(),
      icon: IconAlignJustified,
    },
  ];

  const activeItem = items.filter((item) => item.isActive()).pop() ?? items[0];

  const trigger = (
    <Tooltip
      label={t("Text align")}
      withArrow
      disabled={isOpen}
      withinPortal={tooltipWithinPortal}
    >
      <Button
        variant="default"
        className={classes.control}
        px="5"
        rightSection={<IconChevronDown size={16} />}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor && setIsOpen(!isOpen)}
        disabled={disabled}
        aria-label={t("Text align")}
        aria-haspopup="menu"
        aria-expanded={isOpen}
      >
        <activeItem.icon style={{ width: rem(16) }} stroke={2} />
      </Button>
    </Tooltip>
  );
  if (!editor || !editorState) return trigger;

  return (
    <Menu
      position="bottom-start"
      withArrow={false}
      opened={isOpen}
      onChange={setIsOpen}
      classNames={{ dropdown: classes.menuDropdown, item: classes.menuItem }}
    >
      <Menu.Target>{trigger}</Menu.Target>

      <Menu.Dropdown>
        {items.map((item, index) => (
          <Menu.Item
            key={index}
            leftSection={<item.icon size={16} />}
            rightSection={
              activeItem.name === item.name ? <OptionCheck /> : null
            }
            fw={activeItem.name === item.name ? 500 : undefined}
            onClick={() => {
              if (isEditorReady(editor)) item.command();
              setIsOpen(false);
            }}
          >
            {t(item.name)}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
};
