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
        <div className={classes.menuLabel}>{t("Text color")}</div>
        <div className={classes.colorGrid}>
          {TEXT_COLORS.map(({ name, color }, index) => {
            const applyTextColor = () => {
              if (!isEditorReady(editor)) return;
              if (name === "Default") {
                editor.commands.unsetColor();
              } else {
                editor
                  .chain()
                  .focus()
                  .setColor(color || "")
                  .run();
              }
              setIsOpen(false);
            };
            return (
              <Tooltip key={index} label={t(name)} withArrow>
                <Box
                  role="button"
                  tabIndex={0}
                  data-autofocus={
                    openedFromKeyboard && index === 0 ? true : undefined
                  }
                  data-color-grid="text"
                  data-color-index={index}
                  data-default={!color || undefined}
                  className={classes.colorSwatch}
                  aria-label={t(name)}
                  aria-pressed={!!editorState[`text_${color}`]}
                  onClick={applyTextColor}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      applyTextColor();
                      return;
                    }
                    handleColorKeyNav(e, index, "text");
                  }}
                  style={color ? { color } : undefined}
                >
                  A
                </Box>
              </Tooltip>
            );
          })}
        </div>

        <div className={classes.menuLabel}>{t("Highlight color")}</div>
        <div className={classes.colorGrid}>
          {HIGHLIGHT_COLORS.map(({ name, color }, index) => {
            const applyHighlight = () => {
              if (!isEditorReady(editor)) return;
              if (name === "Default") {
                editor.commands.unsetHighlight();
              } else {
                editor
                  .chain()
                  .focus()
                  .toggleMark("highlight", {
                    color: color || "",
                    colorName: name.toLowerCase() || "",
                  })
                  .run();
              }
              setIsOpen(false);
            };
            return (
              <Tooltip key={index} label={t(name)} withArrow>
                <Box
                  role="button"
                  tabIndex={0}
                  data-color-grid="highlight"
                  data-color-index={index}
                  data-default={!color || undefined}
                  className={clsx(classes.colorSwatch, classes.highlightSwatch)}
                  aria-label={t(name)}
                  aria-pressed={!!editorState[`highlight_${color}`]}
                  onClick={applyHighlight}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      applyHighlight();
                      return;
                    }
                    handleColorKeyNav(e, index, "highlight");
                  }}
                  style={color ? { backgroundColor: color } : undefined}
                >
                  A
                </Box>
              </Tooltip>
            );
          })}
        </div>

        <div className={classes.menuDivider} />
        <UnstyledButton
          data-color-grid="remove"
          className={classes.menuItem}
          onClick={() => {
            if (isEditorReady(editor)) {
              editor.commands.unsetColor();
              editor.commands.unsetHighlight();
            }
            setIsOpen(false);
          }}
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
      </Popover.Dropdown>
    </Popover>
  );
};
