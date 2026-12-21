import { memo, useEffect, useRef, useState } from "react";
import { ActionIcon, Menu, Popover, Tooltip, useDirection } from "@mantine/core";
import { useClickOutside, useMediaQuery } from "@mantine/hooks";
import { IconGripVertical, IconPlus } from "@tabler/icons-react";
import { DragHandle } from "@tiptap/extension-drag-handle-react";
import { Selection } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/core";
import { useTranslation } from "react-i18next";
import classes from "../bubble-menu/bubble-menu.module.css";
import { blockMenuKey } from "../../extensions/drag-handle";
import { useCloseOnIframeFocus } from "../../hooks/use-close-on-iframe-focus";
import { type Block, isCurrentBlock } from "./block-actions";
import { blockRect, nestedOptions, startBlockDrag } from "./block-drag";
import { BlockMenu, InsertBlockMenu } from "./block-menu";
import { startTouchDrag } from "./touch-drag";

const position = {
  ltr: { placement: "left-start" },
  rtl: { placement: "right-start" },
} as const;
const menuMiddlewares = { shift: { crossAxis: true, padding: 8 }, size: true };

type Props = { editor: Editor; templateMode?: boolean };
type MenuKind = "insert" | "actions";

export const BlockHandle = memo(function BlockHandle({ editor, templateMode = false }: Props) {
  const { t } = useTranslation();
  const { dir } = useDirection();
  const compact = useMediaQuery("(max-width: 48em), (pointer: coarse)");
  const target = useRef<Block | null>(null);
  const cancelTouch = useRef<() => void>(null);
  const dragged = useRef(false);
  const [suppressTips, setSuppressTips] = useState(false);
  const [menu, setMenu] = useState<{ kind: MenuKind; block: Block } | null>(null);
  const controls = useRef<HTMLDivElement>(null);
  // Both triggers belong to the same control. Listen in capture so embedded
  // editors can still stop propagation to their parent after we dismiss.
  const dropdown = useClickOutside<HTMLDivElement>(
    (event) => {
      if (!event.composedPath().includes(controls.current)) close();
    },
    null, undefined, !!menu, true,
  );

  const tooltipProps = {
    position: "bottom",
    middlewares: { flip: false, shift: true },
    openDelay: 350,
    transitionProps: { duration: 0 },
    disabled: compact || !!menu || suppressTips,
  } as const;

  function close() {
    setSuppressTips(false);
    setMenu(null);
    if (editor.isDestroyed || !target.current) return;
    editor.view.dispatch(
      editor.state.tr.setMeta(blockMenuKey, -1).setMeta("hideDragHandle", true),
    );
  }

  useCloseOnIframeFocus(!!menu, close);

  function toggle(kind: MenuKind, opened: boolean) {
    if (!opened) return close();
    const block = target.current;
    if (!block || !isCurrentBlock(editor, block)) return;
    if (menu) return setMenu({ kind, block });
    const { tr, selection } = editor.state;
    // Dismiss the inline formatting bubble left by an earlier text selection.
    if (!selection.empty) tr.setSelection(Selection.near(tr.doc.resolve(block.pos)));
    editor.view.dom.blur();
    editor.view.dispatch(tr.setMeta(blockMenuKey, block.pos).setMeta("lockDragHandle", true));
    setMenu({ kind, block });
  }

  useEffect(() => {
    if (!menu) return;
    const onUpdate = () => {
      if (!isCurrentBlock(editor, menu.block)) close();
    };
    editor.on("update", onUpdate);
    return () => {
      editor.off("update", onUpdate);
    };
  }, [editor, menu]);

  useEffect(() => {
    if (editor.isDestroyed) return;
    const dom = editor.view.dom;

    // Touch browsers do not consistently send the mousemove that Tiptap uses for hit testing.
    function onTap(event: PointerEvent) {
      if (event.pointerType === "mouse" || !editor.isEditable) return;
      dom.dispatchEvent(
        new MouseEvent("mousemove", {
          clientX: event.clientX,
          clientY: event.clientY,
        }),
      );
    }
    dom.addEventListener("pointerup", onTap);
    return () => {
      dom.removeEventListener("pointerup", onTap);
      cancelTouch.current?.();
      if (!editor.isDestroyed && blockMenuKey.getState(editor.state)?.find().length) {
        editor.view.dispatch(editor.state.tr.setMeta(blockMenuKey, -1));
      }
    };
  }, [editor]);

  return (
    <DragHandle
      editor={editor}
      nested={nestedOptions}
      computePositionConfig={position[dir]}
      onNodeChange={({ node, pos }) => {
        target.current = node && pos >= 0 ? { node, pos } : null;
      }}
      getReferencedVirtualElement={() => {
        const block = menu?.block ?? target.current;
        if (!block || editor.isDestroyed) return null;
        return { getBoundingClientRect: () => blockRect(editor, block, compact, dir) };
      }}
      onElementDragEnd={() => {
        if (editor.isDestroyed) return;
        editor.view.dragging = null;
        close();
      }}
    >
      <div
        ref={controls}
        className="block-controls"
        data-compact={compact || undefined}
        onPointerDownCapture={() => { if (!menu) setSuppressTips(true); }}
        onPointerUpCapture={() => { if (!menu) setSuppressTips(false); }}
        onKeyDownCapture={(event) => {
          if (event.key !== "Escape" || !menu) return;
          requestAnimationFrame(() => {
            if (!editor.isDestroyed && !target.current) editor.view.focus();
          });
        }}
        onMouseLeave={(event) => {
          // The pointer can leave the button before the native dragstart fires.
          if (event.buttons || menu || cancelTouch.current || editor.isDestroyed || !target.current) {
            return;
          }
          if (event.relatedTarget instanceof Node && editor.view.dom.contains(event.relatedTarget)) {
            return;
          }
          if (!editor.view.dragging) close();
        }}
        onDragStartCapture={(event) => {
          if (menu || cancelTouch.current) {
            event.preventDefault();
            event.stopPropagation();
            return;
          }
          setSuppressTips(true);
          startBlockDrag(editor, target.current, event.nativeEvent);
        }}
      >
        <Popover
          opened={menu?.kind === "insert"}
          onChange={(opened) => toggle("insert", opened)}
          closeOnClickOutside={false}
          position="bottom-start"
          middlewares={menuMiddlewares}
          width={248}
          trapFocus={!compact}
          returnFocus={false}
          shadow="md"
          withinPortal
        >
          <Popover.Target>
            <Tooltip label={t("Add block below")} {...tooltipProps}>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={t("Add block below")}
                aria-haspopup="dialog"
                aria-expanded={menu?.kind === "insert"}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => toggle("insert", menu?.kind !== "insert")}
              >
                <IconPlus size={18} stroke={1.75} />
              </ActionIcon>
            </Tooltip>
          </Popover.Target>
          <Popover.Dropdown
            ref={menu?.kind === "insert" ? dropdown : undefined}
            p={4}
            className={`${classes.menuDropdown} block-menu-scroll print-hide`}
          >
            {menu?.kind === "insert" && (
              <InsertBlockMenu
                editor={editor}
                block={menu.block}
                compact={compact}
                templateMode={templateMode}
                close={close}
              />
            )}
          </Popover.Dropdown>
        </Popover>
        <Menu
          opened={menu?.kind === "actions"}
          onChange={(opened) => toggle("actions", opened)}
          closeOnClickOutside={false}
          position="bottom-start"
          middlewares={menuMiddlewares}
          width={212}
          classNames={{
            dropdown: classes.menuDropdown,
            item: classes.menuItem,
            label: classes.menuLabel,
            divider: classes.menuDivider,
          }}
          trapFocus={!compact}
          returnFocus={false}
          preventPositionChangeWhenVisible={false}
          shadow="md"
          withinPortal
        >
          <Menu.Target>
            <Tooltip label={t("Drag to move, click for actions")} {...tooltipProps}>
              <ActionIcon
                variant="subtle"
                color="gray"
                className="block-grip"
                aria-label={t("Block actions")}
                aria-haspopup="menu"
                aria-expanded={menu?.kind === "actions"}
                draggable={!menu}
                onPointerDown={(event) => {
                  dragged.current = false;
                  const block = target.current;
                  if (event.pointerType === "mouse" || !event.isPrimary || menu || !block) return;
                  cancelTouch.current = startTouchDrag(
                    editor,
                    block,
                    event.currentTarget,
                    event.nativeEvent,
                    () => { dragged.current = true; },
                    () => {
                      cancelTouch.current = null;
                      if (dragged.current) close();
                    },
                  );
                }}
                onClickCapture={(event) => {
                  if (dragged.current) event.stopPropagation();
                }}
                onContextMenu={(event) => {
                  event.preventDefault();
                  if (!cancelTouch.current) toggle("actions", true);
                }}
              >
                <IconGripVertical size={18} />
              </ActionIcon>
            </Tooltip>
          </Menu.Target>
          <Menu.Dropdown
            ref={menu?.kind === "actions" ? dropdown : undefined}
            className="block-menu-scroll print-hide"
          >
            {menu?.kind === "actions" && (
              <BlockMenu
                editor={editor}
                block={menu.block}
                compact={compact}
                templateMode={templateMode}
                close={close}
              />
            )}
          </Menu.Dropdown>
        </Menu>
      </div>
    </DragHandle>
  );
});
