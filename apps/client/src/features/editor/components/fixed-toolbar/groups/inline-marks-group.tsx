import { FC } from "react";
import type { Editor } from "@tiptap/react";
import { ActionIcon, Menu, Tooltip } from "@mantine/core";
import {
  IconBold,
  IconChevronDown,
  IconClearFormatting,
  IconCode,
  IconIndentDecrease,
  IconIndentIncrease,
  IconItalic,
  IconStrikethrough,
  IconSubscript,
  IconSuperscript,
  IconUnderline,
} from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import clsx from "clsx";
import type { ToolbarState } from "../use-toolbar-state";
import { decreaseIndent, increaseIndent } from "../fixed-toolbar.utils";
import classes from "../fixed-toolbar.module.css";

interface Props {
  editor: Editor | null;
  state: ToolbarState | null;
}

export const InlineMarksGroup: FC<Props> = ({ editor, state }) => {
  const { t } = useTranslation();

  return (
    <ActionIcon.Group>
      <Tooltip label={t("Bold")} withArrow>
        <ActionIcon
          variant="subtle"
          color="dark"
          size="md"
          aria-label={t("Bold")}
          aria-pressed={state?.isBold}
          disabled={state?.canBold === false}
          className={clsx({ [classes.active]: state?.isBold })}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          <IconBold size={16} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label={t("Underline")} withArrow>
        <ActionIcon
          variant="subtle"
          color="dark"
          size="md"
          aria-label={t("Underline")}
          aria-pressed={state?.isUnderline}
          disabled={state?.canUnderline === false}
          className={clsx({ [classes.active]: state?.isUnderline })}
          onClick={() => editor?.chain().focus().toggleUnderline().run()}
        >
          <IconUnderline size={16} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label={t("Italic")} withArrow>
        <ActionIcon
          variant="subtle"
          color="dark"
          size="md"
          aria-label={t("Italic")}
          aria-pressed={state?.isItalic}
          disabled={state?.canItalic === false}
          className={clsx({ [classes.active]: state?.isItalic })}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          <IconItalic size={16} />
        </ActionIcon>
      </Tooltip>
      <Menu shadow="md" position="bottom-start" withArrow={false}>
        <Menu.Target>
          <ActionIcon
            variant="subtle"
            color="dark"
            size="md"
            aria-label={t("More inline formatting")}
          >
            <IconChevronDown size={14} />
          </ActionIcon>
        </Menu.Target>
        <Menu.Dropdown>
          {editor && <MoreInlineFormattingItems editor={editor} />}
        </Menu.Dropdown>
      </Menu>
    </ActionIcon.Group>
  );
};

// Rendered only while the menu is open, so the checks see the current selection.
function MoreInlineFormattingItems({ editor }: { editor: Editor }) {
  const { t } = useTranslation();

  return (
    <>
      <Menu.Item
        leftSection={<IconStrikethrough size={16} />}
        disabled={!editor.can().toggleStrike()}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        {t("Strikethrough")}
      </Menu.Item>
      <Menu.Item
        leftSection={<IconCode size={16} />}
        disabled={!editor.can().toggleCode()}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        {t("Inline code")}
      </Menu.Item>
      <Menu.Item
        leftSection={<IconSubscript size={16} />}
        disabled={!editor.can().toggleSubscript()}
        onClick={() => editor.chain().focus().toggleSubscript().run()}
      >
        {t("Subscript")}
      </Menu.Item>
      <Menu.Item
        leftSection={<IconSuperscript size={16} />}
        disabled={!editor.can().toggleSuperscript()}
        onClick={() => editor.chain().focus().toggleSuperscript().run()}
      >
        {t("Superscript")}
      </Menu.Item>
      <Menu.Divider />
      <Menu.Item
        leftSection={<IconIndentIncrease size={16} />}
        disabled={!increaseIndent(editor, editor.can().chain())}
        onClick={() => increaseIndent(editor)}
      >
        {t("Increase indent")}
      </Menu.Item>
      <Menu.Item
        leftSection={<IconIndentDecrease size={16} />}
        disabled={!decreaseIndent(editor, editor.can().chain())}
        onClick={() => decreaseIndent(editor)}
      >
        {t("Decrease indent")}
      </Menu.Item>
      <Menu.Divider />
      <Menu.Item
        leftSection={<IconClearFormatting size={16} />}
        onClick={() => editor.chain().focus().unsetAllMarks().run()}
      >
        {t("Clear formatting")}
      </Menu.Item>
    </>
  );
}
