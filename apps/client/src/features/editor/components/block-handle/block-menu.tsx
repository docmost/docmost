import { useMemo, useState } from "react";
import type { Editor } from "@tiptap/core";
import { Fragment } from "@tiptap/pm/model";
import { Menu, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { useAtomValue, useSetAtom } from "jotai";
import { useTranslation } from "react-i18next";
import {
  IconArrowDown, IconArrowLeft, IconArrowUp, IconBlockquote, IconCaretRightFilled,
  IconCheckbox, IconChevronRight, IconClipboard, IconCode, IconCopy, IconH1,
  IconH2, IconH3, IconInfoCircle, IconLink, IconList, IconListNumbers, IconPaint, IconRepeat,
  IconQuote, IconSparkles, IconTrash, IconTypography,
} from "@tabler/icons-react";
import { copyToClipboard } from "@docmost/editor-ext";
import { OptionCheck } from "@/components/ui/option-check";
import { SearchInput } from "@/components/ui/search-input";
import { workspaceAtom } from "@/features/user/atoms/current-user-atom";
import { showAiMenuAtom } from "../../atoms/editor-atoms";
import { copyNodeToClipboard } from "../../utils/copy-node-to-clipboard";
import { BlockColors, canColorBlock } from "./block-colors";
import CommandList from "../slash-menu/command-list";
import { getSuggestionItems, TEMPLATE_EXCLUDED_SLASH_ITEMS } from "../slash-menu/menu-items";
import type { SlashMenuItemType } from "../slash-menu/types";
import {
  type Block, blockType, canConvertToCode, canMove, changeBlockType, deleteBlock, duplicateBlock,
  insertBelow, isCurrentBlock, isListItem, moveBlock, selectBlockText,
} from "./block-actions";

type MenuProps = {
  editor: Editor;
  block: Block;
  templateMode: boolean;
  compact: boolean;
  close: () => void;
};

export function InsertBlockMenu({
  editor, block, templateMode, compact, close,
}: MenuProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const items = useMemo(() => {
    if (!isCurrentBlock(editor, block)) return {};
    const excluded = new Set(templateMode ? TEMPLATE_EXCLUDED_SLASH_ITEMS : []);
    const $pos = editor.state.doc.resolve(block.pos);
    for (let depth = $pos.depth; depth > 0; depth--) {
      const name = $pos.node(depth).type.name;
      if (name === "tabs") excluded.add("Tabs");
      if (name === "transclusionSource") excluded.add("Synced block");
    }
    return getSuggestionItems({ query, editor, excludeItems: excluded });
  }, [editor, block, templateMode, query]);

  function insert(item: SlashMenuItemType) {
    close();
    const range = insertBelow(editor, block);
    if (range) item.command({ editor, range });
  }

  return (
    <>
      <SearchInput
        data-autofocus={!compact || undefined}
        aria-label={t("Search blocks")}
        placeholder={t("Search blocks")}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
        mb={4}
      />
      {Object.keys(items).length ? (
        <CommandList items={items} editor={editor} command={insert} embedded />
      ) : (
        <Text size="sm" c="dimmed" p="xs">{t("No results found")}</Text>
      )}
    </>
  );
}

const types = [
  { type: "paragraph", name: "Text", icon: IconTypography },
  { type: "heading", level: 1, name: "Heading 1", icon: IconH1 },
  { type: "heading", level: 2, name: "Heading 2", icon: IconH2 },
  { type: "heading", level: 3, name: "Heading 3", icon: IconH3 },
  { type: "taskList", name: "To-do List", icon: IconCheckbox },
  { type: "bulletList", name: "Bullet List", icon: IconList },
  { type: "orderedList", name: "Numbered List", icon: IconListNumbers },
  { type: "blockquote", name: "Blockquote", icon: IconBlockquote },
  { type: "transclusionSource", name: "Synced block", icon: IconQuote },
  { type: "codeBlock", name: "Code", icon: IconCode },
  { type: "callout", name: "Callout", icon: IconInfoCircle },
  { type: "details", name: "Toggle block", icon: IconCaretRightFilled },
];

function getAnchor(editor: Editor, block: Block) {
  // A list item's stable anchor belongs to its leading paragraph.
  const item = isListItem(block.node);
  const id = item ? block.node.firstChild?.attrs.id : block.node.attrs.id;
  if (!id) return null;
  const dom = editor.view.nodeDOM(item ? block.pos + 1 : block.pos);
  if (!(dom instanceof HTMLElement)) return null;
  if (dom.id !== id && dom.dataset.id !== id && dom.firstElementChild?.getAttribute("data-id") !== id) {
    return null;
  }
  return window.location.origin + window.location.pathname + "#" + id;
}

export function BlockMenu({ editor, block, compact, templateMode, close }: MenuProps) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [submenu, setSubmenu] = useState<"Turn into" | "Colors" | null>(null);
  const workspace = useAtomValue(workspaceAtom);
  const setShowAiMenu = useSetAtom(showAiMenuAtom);

  if (!isCurrentBlock(editor, block)) return null;
  const { node, pos } = block;
  const $pos = editor.state.doc.resolve(pos);
  const anchor = templateMode ? null : getAnchor(editor, block);
  const currentType = blockType(editor, block);
  const active = types.find(({ type, level }) =>
    type === currentType && (!level || node.attrs.level === level),
  );
  const canConvert = (active || currentType === "heading") && currentType !== "transclusionSource" &&
    (node.isTextblock || node.firstChild?.isTextblock);
  const matches = (label: string) => t(label).toLowerCase().includes(query.trim().toLowerCase());

  const typeItems = types.map(({ name, type, level, icon: Icon }) => {
    if (!editor.schema.nodes[type]) return null;
    if (type === "codeBlock" && !canConvertToCode(node)) return null;
    if (type === "transclusionSource") {
      if (templateMode) return null;
      for (let depth = $pos.depth; depth > 0; depth--) {
        if ($pos.node(depth).type.name === type) return null;
      }
    }
    const selected = active?.name === name;
    return (
      <Menu.Item
        key={name}
        aria-current={selected || undefined}
        fw={selected ? 500 : undefined}
        leftSection={<Icon size={16} />}
        rightSection={selected && <OptionCheck />}
        onClick={() => {
          if (!selected) changeBlockType(editor, block, type, level);
        }}
      >
        {t(name)}
      </Menu.Item>
    );
  });

  const colors = <BlockColors editor={editor} block={block} close={close} />;
  if (compact && submenu) {
    return (
      <>
        <Menu.Item
          closeMenuOnClick={false}
          leftSection={<IconArrowLeft size={16} />}
          onClick={() => setSubmenu(null)}
        >
          {t("Back")}
        </Menu.Item>
        <Menu.Divider />
        {submenu === "Turn into" ? typeItems : colors}
      </>
    );
  }

  async function copy(link?: string) {
    if (!isCurrentBlock(editor, block)) return;
    try {
      if (link) {
        if (!(await copyToClipboard(link))) throw new Error();
      } else {
        const content = isListItem(node) ? $pos.parent.copy(Fragment.from(node)) : node;
        await copyNodeToClipboard(editor, content);
      }
      notifications.show({ message: t("Copied") });
    } catch {
      notifications.show({ message: t("Failed to copy"), color: "red" });
    }
  }

  const actions: {
    name: string;
    icon: typeof IconCopy;
    run: () => void;
    color?: string;
    disabled?: boolean;
  }[][] = [
    [
      { name: "Duplicate", icon: IconCopy, run: () => duplicateBlock(editor, block) },
      { name: "Copy to clipboard", icon: IconClipboard, run: () => copy() },
      anchor && { name: "Copy anchor link", icon: IconLink, run: () => copy(anchor) },
    ],
    [
      workspace?.settings?.ai?.generative && {
        name: "Ask AI", icon: IconSparkles,
        run: () => { if (selectBlockText(editor, block)) setShowAiMenu(true); },
      },
    ],
    [
      { name: "Move up", icon: IconArrowUp, disabled: !canMove($pos, -1), run: () => moveBlock(editor, block, -1) },
      { name: "Move down", icon: IconArrowDown, disabled: !canMove($pos, 1), run: () => moveBlock(editor, block, 1) },
    ],
    [
      { name: "Delete", icon: IconTrash, color: "red", run: () => deleteBlock(editor, block) },
    ],
  ];
  const groups = actions.map((group) => group.filter((action) => action && matches(action.name)))
    .filter((group) => group.length);
  const submenus = [
    { name: "Turn into" as const, icon: IconRepeat, enabled: canConvert, content: typeItems },
    { name: "Colors" as const, icon: IconPaint, enabled: canColorBlock(editor, block), content: colors },
  ].filter(({ name, enabled }) => enabled && matches(name));

  return (
    <>
      <Menu.Search
        size="sm"
        aria-label={t("Search actions")}
        placeholder={t("Search actions")}
        data-autofocus={!compact || undefined}
        mb={4}
        value={query}
        onChange={(event) => {
          setSubmenu(null);
          setQuery(event.currentTarget.value);
        }}
      />
      {active && !query && <Menu.Label>{t(active.name)}</Menu.Label>}
      {submenus.map(({ name, icon: Icon, content }) => compact ? (
        <Menu.Item
          key={name}
          leftSection={<Icon size={16} />}
          rightSection={<IconChevronRight size={14} />}
          closeMenuOnClick={false}
          onClick={() => setSubmenu(name)}
        >
          {t(name)}
        </Menu.Item>
      ) : (
        <Menu.Sub
          key={name}
          opened={submenu === name}
          onChange={(opened) => setSubmenu((current) =>
            opened ? name : current === name ? null : current,
          )}
          position="right-start"
          floatingStrategy="fixed"
          openDelay={75}
          closeDelay={120}
        >
          <Menu.Sub.Target>
            <Menu.Sub.Item
              leftSection={<Icon size={16} />}
              rightSection={<IconChevronRight size={14} />}
              onClick={() => setSubmenu(name)}
            >
              {t(name)}
            </Menu.Sub.Item>
          </Menu.Sub.Target>
          <Menu.Sub.Dropdown w={200} className="block-menu-scroll">
            {content}
          </Menu.Sub.Dropdown>
        </Menu.Sub>
      ))}
      {groups.map((group, index) => (
        <div key={group[0].name}>
          {index > 0 && <Menu.Divider />}
          {group.map(({ name, icon: Icon, run, disabled, color }) => (
            <Menu.Item
              key={name}
              leftSection={<Icon size={16} />}
              disabled={disabled}
              c={color}
              onClick={run}
            >
              {t(name)}
            </Menu.Item>
          ))}
        </div>
      ))}
      {!groups.length && !submenus.length && <Menu.Label>{t("No results found")}</Menu.Label>}
    </>
  );
}
