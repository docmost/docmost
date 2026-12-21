import React, { Dispatch, FC, SetStateAction, useState } from "react";
import { IconChevronDown, IconEraser } from "@tabler/icons-react";
import {
  Box,
  Button,
  FocusTrap,
  Popover,
  rem,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { useTranslation } from "react-i18next";
import { isEditorReady } from "@docmost/editor-ext";
import clsx from "clsx";
import classes from "./bubble-menu.module.css";

export interface BubbleColorMenuItem {
  name: string;
  color: string;
}

interface ColorSelectorProps {
  editor: Editor | null;
  isOpen: boolean;
  setIsOpen: Dispatch<SetStateAction<boolean>>;
  disabled?: boolean;
  tooltipWithinPortal?: boolean;
}

const TEXT_COLORS: BubbleColorMenuItem[] = [
  {
    name: "Default",
    color: "",
  },
  {
    name: "Blue",
    color: "#2563EB",
  },
  {
    name: "Green",
    color: "#008A00",
  },
  {
    name: "Purple",
    color: "#9333EA",
  },
  {
    name: "Red",
    color: "#E00000",
  },
  {
    name: "Yellow",
    color: "#EAB308",
  },
  {
    name: "Orange",
    color: "#FFA500",
  },
  {
    name: "Pink",
    color: "#BA4081",
  },
  {
    name: "Gray",
    color: "#A8A29E",
  },
  {
    name: "Brown",
    color: "#92400E",
  },
];

const HIGHLIGHT_COLORS: BubbleColorMenuItem[] = [
  {
    name: "Default",
    color: "",
  },
  {
    name: "Blue",
    color: "#98d8f2",
  },
  {
    name: "Green",
    color: "#7edb6c",
  },
  {
    name: "Purple",
    color: "#e0d6ed",
  },
  {
    name: "Red",
    color: "#ffc6c2",
  },
  {
    name: "Yellow",
    color: "#faf594",
  },
  {
    name: "Orange",
    color: "#f5c8a9",
  },
  {
    name: "Pink",
    color: "#f5cfe0",
  },
  {
    name: "Gray",
    color: "#dfdfd7",
  },
  {
    name: "Brown",
    color: "#d7c4b7",
  },
];

const COLOR_GRID_COLS = 5;

function focusSwatch(grid: "text" | "highlight", index: number) {
  const el = document.querySelector<HTMLElement>(
    `[data-color-grid="${grid}"][data-color-index="${index}"]`,
  );
  el?.focus();
}

function handleColorKeyNav(
  e: React.KeyboardEvent<HTMLDivElement>,
  index: number,
  grid: "text" | "highlight",
) {
  const cols = COLOR_GRID_COLS;
  const total = grid === "text" ? TEXT_COLORS.length : HIGHLIGHT_COLORS.length;
  const col = index % cols;

  if (e.key === "ArrowRight") {
    e.preventDefault();
    if (index < total - 1) focusSwatch(grid, index + 1);
    return;
  }
  if (e.key === "ArrowLeft") {
    e.preventDefault();
    if (index > 0) focusSwatch(grid, index - 1);
    return;
  }
  if (e.key === "ArrowDown") {
    e.preventDefault();
    const next = index + cols;
    if (next < total) {
      focusSwatch(grid, next);
    } else if (grid === "text") {
      focusSwatch("highlight", Math.min(col, HIGHLIGHT_COLORS.length - 1));
    } else if (grid === "highlight") {
      document
        .querySelector<HTMLElement>('[data-color-grid="remove"]')
        ?.focus();
    }
    return;
  }
  if (e.key === "ArrowUp") {
    e.preventDefault();
    const prev = index - cols;
    if (prev >= 0) {
      focusSwatch(grid, prev);
    } else if (grid === "highlight") {
      const lastRowStart = Math.floor((TEXT_COLORS.length - 1) / cols) * cols;
      focusSwatch("text", Math.min(lastRowStart + col, TEXT_COLORS.length - 1));
    }
    return;
  }
}

export const ColorSelector: FC<ColorSelectorProps> = ({
  editor,
  isOpen,
  setIsOpen,
  disabled,
  tooltipWithinPortal = false,
}) => {
  const { t } = useTranslation();
  const [openedFromKeyboard, setOpenedFromKeyboard] = useState(false);

  const editorState = useEditorState({
    editor,
    selector: (ctx) => {
      if (!ctx.editor) {
        return null;
      }

      const activeColors: Record<string, boolean> = {};
      TEXT_COLORS.forEach(({ color }) => {
        activeColors[`text_${color}`] = ctx.editor.isActive("textStyle", {
          color,
        });
      });
      HIGHLIGHT_COLORS.forEach(({ color }) => {
        activeColors[`highlight_${color}`] = ctx.editor.isActive("highlight", {
          color,
        });
      });

      return activeColors;
    },
  });

  const textColor = useEditorState({
    editor,
    selector: (ctx) => {
      if (!ctx.editor) {
        return null;
      }

      const color: string | undefined =
        ctx.editor.getAttributes("textStyle").color;
      return color && ctx.editor.isActive("textStyle", { color })
        ? color
        : null;
    },
  });

  const isImportedTextColor =
    !!textColor &&
    !TEXT_COLORS.some(
      ({ color }) => color.toLowerCase() === textColor.toLowerCase(),
    );

  const activeHighlightItem = HIGHLIGHT_COLORS.find(
    ({ color }) => editorState?.[`highlight_${color}`],
  );

  const trigger = (
    <Tooltip
      label={t("Text color")}
      withArrow
      withinPortal={tooltipWithinPortal}
    >
      <Button
        variant="default"
        rightSection={<IconChevronDown size={16} />}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          // A keyboard press clicks with detail 0.
          setOpenedFromKeyboard(e.detail === 0);
          if (editor) setIsOpen(!isOpen);
        }}
        disabled={disabled}
        data-highlight-color={activeHighlightItem?.color || ""}
        className={clsx([
          "color-selector-trigger",
          classes.control,
          classes.buttonRoot,
        ])}
        style={{
          fontWeight: 500,
          fontSize: rem(16),
        }}
        aria-label={t("Text color")}
        aria-haspopup="dialog"
        aria-expanded={isOpen}
      >
        <span className={classes.textColorIcon}>
          A
          <span
            className={clsx(classes.textColorBar, {
              [classes.importedTextColor]: isImportedTextColor,
            })}
            data-text-color={textColor ?? undefined}
            style={
              textColor
                ? ({ "--text-color": textColor } as React.CSSProperties)
                : undefined
            }
          />
        </span>
      </Button>
    </Tooltip>
  );
  if (!editor || !editorState) return trigger;

  return (
    <Popover opened={isOpen} onChange={setIsOpen} trapFocus>
      <Popover.Target>{trigger}</Popover.Target>

      <Popover.Dropdown
        className={classes.menuDropdown}
        onMouseDown={(e) => e.preventDefault()}
      >
        {/* After a mouse click, keep focus off the swatches. */}
        {!openedFromKeyboard && <FocusTrap.InitialFocus />}
        <ColorPalette
          openedFromKeyboard={openedFromKeyboard}
          isActive={(kind, color) => !!editorState[`${kind}_${color}`]}
          onSelect={(choice) => {
            if (!isEditorReady(editor)) return;
            if (choice.kind === "remove") {
              editor.chain().unsetColor().unsetHighlight().run();
            } else if (choice.kind === "text") {
              if (choice.color) editor.chain().focus().setColor(choice.color).run();
              else editor.commands.unsetColor();
            } else if (choice.color) {
              editor.chain().focus().toggleMark("highlight", {
                color: choice.color,
                colorName: choice.name.toLowerCase(),
              }).run();
            } else {
              editor.commands.unsetHighlight();
            }
            setIsOpen(false);
          }}
        />
      </Popover.Dropdown>
    </Popover>
  );
};

export type ColorChoice =
  | ({ kind: "text" | "highlight" } & BubbleColorMenuItem)
  | { kind: "remove" };

interface ColorPaletteProps {
  openedFromKeyboard?: boolean;
  inMenu?: boolean;
  isActive: (kind: "text" | "highlight", color: string) => boolean;
  onSelect: (choice: ColorChoice) => void;
}

// The inline toolbar and the block menu share swatches and keyboard navigation.
// Only the caller decides which range receives the formatting.
export function ColorPalette({
  openedFromKeyboard, inMenu, isActive, onSelect,
}: ColorPaletteProps) {
  const { t } = useTranslation();
  return (
    <>
      {(["text", "highlight"] as const).map((kind) => {
        const text = kind === "text";
        const label = text ? t("Text color") : t("Highlight color");
        const colors = text ? TEXT_COLORS : HIGHLIGHT_COLORS;
        return (
          <React.Fragment key={kind}>
            <div className={classes.menuLabel}>{label}</div>
            <div className={classes.colorGrid} role="group" aria-label={label}>
              {colors.map(({ name, color }, index) => {
                const choose = () => onSelect({ kind, name, color });
                return (
                  <Tooltip key={name} label={t(name)} withArrow>
                    <Box
                      role="button"
                      tabIndex={0}
                      data-autofocus={(openedFromKeyboard && text && index === 0) || undefined}
                      data-menu-item={inMenu || undefined}
                      data-color-grid={kind}
                      data-color-index={index}
                      data-default={!color || undefined}
                      data-text-color={(text && color) || undefined}
                      data-highlight-color={(!text && color) || undefined}
                      className={clsx(classes.colorSwatch, !text && classes.highlightSwatch)}
                      aria-label={t(name)}
                      aria-pressed={isActive(kind, color)}
                      onClick={choose}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          choose();
                          return;
                        }
                        handleColorKeyNav(e, index, kind);
                      }}
                      style={!color ? undefined : ({ [text ? "--text-color" : "--highlight-color"]: color } as React.CSSProperties)}
                    >
                      A
                    </Box>
                  </Tooltip>
                );
              })}
            </div>
          </React.Fragment>
        );
      })}
      <div className={classes.menuDivider} />
      <UnstyledButton
        data-color-grid="remove"
        className={classes.menuItem}
        onClick={() => onSelect({ kind: "remove" })}
        onKeyDown={(e) => {
          if (e.key === "ArrowUp") {
            e.preventDefault();
            const lastRowStart =
              Math.floor((HIGHLIGHT_COLORS.length - 1) / COLOR_GRID_COLS) *
              COLOR_GRID_COLS;
            focusSwatch("highlight", lastRowStart);
          }
        }}
      >
        <IconEraser size={16} />
        <span className={classes.menuItemLabel}>{t("Remove color")}</span>
      </UnstyledButton>
    </>
  );
}
