import { Editor } from "@tiptap/react";
import { ActionIcon, TextInput } from "@mantine/core";
import { useDebouncedCallback, useMediaQuery } from "@mantine/hooks";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type JSX,
} from "react";
import { createPortal } from "react-dom";
import { useAtom } from "jotai";
import { IconArrowUp } from "@tabler/icons-react";
import { showAiMenuAtom } from "@/features/editor/atoms/editor-atoms.ts";
import { useAiGenerateStreamMutation } from "@/ee/ai/queries/ai-query.ts";
import { AiAction } from "@/ee/ai/types/ai.types.ts";
import {
  CommandItem,
  commandItems,
  CommandSet,
  getSubmenuItems,
  OpenSubmenu,
} from "./command-items.ts";
import { CommandSelector } from "./command-selector.tsx";
import { ResultPreview } from "./result-preview.tsx";
import classes from "./ai-menu.module.css";
import { marked } from "marked";
import { DOMSerializer } from "@tiptap/pm/model";
import { copyToClipboard, htmlToMarkdown, isEditorReady } from "@docmost/editor-ext";
import { useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";

interface EditorAiMenuProps {
  editor: Editor | null;
  applyEdit?: (apply: () => void) => void;
}

const EditorAiMenu = ({
  editor,
  applyEdit = (apply) => apply(),
}: EditorAiMenuProps): JSX.Element | null => {
  const { t } = useTranslation();
  const aiGenerateStreamMutation = useAiGenerateStreamMutation();
  const location = useLocation();
  const isSmBreakpoint = useMediaQuery("(max-width: 48em)");
  const canHover = useMediaQuery("(hover: hover) and (pointer: fine)");
  const withSubmenus = canHover && !isSmBreakpoint;
  const [showAiMenu, setShowAiMenu] = useAtom(showAiMenuAtom);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [prompt, setPrompt] = useState("");
  const [output, setOutput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [activeCommandSet, setActiveCommandSet] = useState<CommandSet>("main");
  const [openSubmenu, setOpenSubmenu] = useState<OpenSubmenu | null>(null);
  const [lastAction, setLastAction] = useState<CommandItem | null>(null);
  const [menuPlacement, setMenuPlacement] = useState<{
    top: number;
    left: number;
    width: number;
  }>({
    top: 0,
    left: 0,
    width: 0,
  });
  const currentItems = useMemo(() => {
    return commandItems[activeCommandSet].filter((item) => {
      return item.name.toLowerCase().includes(prompt.toLowerCase());
    });
  }, [prompt, output, activeCommandSet]);
  const updateMenuPlacement = useCallback(() => {
    if (!isEditorReady(editor) || !showAiMenu) return;

    const { view } = editor;
    const { from, to } = editor.state.selection;
    const editorRect = view.dom.getBoundingClientRect();
    const fromCoords = view.coordsAtPos(from);
    const toCoords = view.coordsAtPos(to);
    const topOffset = 8;
    const editorPadding = isSmBreakpoint ? 16 : 48;

    const anchorBottom =
      toCoords.bottom > 0 && toCoords.bottom < window.innerHeight
        ? toCoords.bottom
        : fromCoords.bottom;

    const menuMaxWidth = 600;
    const editorLeft = editorRect.left + editorPadding;
    const editorRight = editorRect.right - editorPadding;
    const availableWidth = editorRight - editorLeft;
    const menuWidth = Math.min(menuMaxWidth, availableWidth);

    let menuLeft = Math.max(editorLeft, fromCoords.left);
    if (menuLeft + menuWidth > editorRight) {
      menuLeft = editorRight - menuWidth;
    }
    menuLeft = Math.max(editorLeft, menuLeft);

    setMenuPlacement({
      top: anchorBottom + topOffset + window.scrollY,
      left: menuLeft + window.scrollX,
      width: menuWidth,
    });
  }, [editor, showAiMenu, isSmBreakpoint]);
  const resetMenu = useCallback(() => {
    setPrompt("");
    setOutput("");
    setActiveCommandSet("main");
    setOpenSubmenu(null);
    setLastAction(null);
    aiGenerateStreamMutation.reset();
  }, [aiGenerateStreamMutation.reset]);
  const handleSubmenuChange = useCallback(
    (commandSet: CommandSet, opened: boolean) => {
      // a late close from the previous submenu must not close the one just opened
      setOpenSubmenu((current) => {
        if (opened) {
          return current?.commandSet === commandSet
            ? current
            : { commandSet, selectedIndex: -1 };
        }
        return current?.commandSet === commandSet ? null : current;
      });
    },
    [],
  );
  const debouncedUpdateMenuPlacement = useDebouncedCallback(
    updateMenuPlacement,
    60,
  );
  const handleGenerate = useCallback(
    (item?: CommandItem) => {
      if (!isEditorReady(editor) || isLoading) return;

      let command: CommandItem | null = item || null;

      if (!command) {
        if (!prompt) return;

        command = {
          id: "custom",
          name: "Custom",
          action: AiAction.CUSTOM,
          prompt,
        };
      }

      const { from, to } = editor.state.selection;
      const slice = editor.state.doc.slice(from, to);
      const serializer = DOMSerializer.fromSchema(editor.schema);
      const fragment = serializer.serializeFragment(slice.content);
      const wrapper = document.createElement("div");
      wrapper.appendChild(fragment);
      const content = htmlToMarkdown(wrapper.innerHTML);

      setOutput("");
      setIsLoading(true);
      aiGenerateStreamMutation.mutate({
        action: command.action,
        prompt: command.prompt,
        content,
        onChunk: (chunk) => {
          setOutput((output) => output + chunk.content);
        },
        onComplete: () => {
          setPrompt("");
          setIsLoading(false);
          setActiveCommandSet("result");
        },
        onError: () => {
          setIsLoading(false);
          resetMenu();
        },
      });
      setLastAction(command);
    },
    [
      editor,
      prompt,
      isLoading,
      aiGenerateStreamMutation.mutateAsync,
      resetMenu,
    ],
  );
  const handleCommand = useCallback(
    (item?: CommandItem) => {
      setPrompt("");

      if (!item) {
        return handleGenerate();
      }
      if (item.id === "back") {
        return setActiveCommandSet("main");
      }
      if (item.id === "result-replace") {
        if (!isEditorReady(editor)) return setShowAiMenu(false);
        const chain = editor.chain().focus();

        if (lastAction.action === AiAction.CONTINUE_WRITING) {
          chain.setTextSelection(editor.state.selection.to);
        }

        const html = (marked.parse(output) as string).trim();
        const isSingleParagraph =
          html.startsWith("<p>") &&
          html.endsWith("</p>") &&
          html.lastIndexOf("<p>") === 0;

        // Strip <p> wrapper for single-paragraph output to preserve inline context,
        // then decode HTML entities via DOMParser since TipTap would otherwise
        // treat the tagless string as plain text and insert entities literally.
        const content = isSingleParagraph
          ? new DOMParser().parseFromString(html.slice(3, -4), "text/html")
              .body.innerHTML
          : html;

        applyEdit(() => chain.insertContent(content).run());

        return setShowAiMenu(false);
      }
      if (item.id === "result-insert-below") {
        if (!isEditorReady(editor)) return setShowAiMenu(false);
        applyEdit(() => {
          editor
            .chain()
            .focus()
            .setTextSelection(editor.state.selection.to)
            .insertContent(marked.parse(output))
            .run();
        });

        return setShowAiMenu(false);
      }
      if (item.id === "result-copy") {
        copyToClipboard(output);

        return setShowAiMenu(false);
      }
      if (item.id === "result-discard") {
        setOutput("");

        return resetMenu();
      }
      if (item.id === "result-try-again" && lastAction) {
        return handleGenerate(lastAction);
      }
      if (item.subCommandSet) {
        return setActiveCommandSet(item.subCommandSet);
      }

      return handleGenerate(item);
    },
    [editor, output, lastAction, handleGenerate, resetMenu, applyEdit],
  );
  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      const totalItems = currentItems.length;
      const cycleSize = totalItems + 1;
      const selectedItem = currentItems[selectedIndex];

      if (openSubmenu && openSubmenu.selectedIndex >= 0) {
        const subItems = getSubmenuItems(openSubmenu.commandSet);

        if (event.key === "Escape" || event.key === "ArrowLeft") {
          event.preventDefault();

          return setOpenSubmenu(null);
        }

        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          const direction = event.key === "ArrowDown" ? 1 : -1;

          return setOpenSubmenu({
            ...openSubmenu,
            selectedIndex:
              (openSubmenu.selectedIndex + direction + subItems.length) %
              subItems.length,
          });
        }

        if (event.key === "Enter") {
          event.preventDefault();

          return handleCommand(subItems[openSubmenu.selectedIndex]);
        }

        return;
      }

      if (event.key === "Escape") {
        if (openSubmenu) return setOpenSubmenu(null);

        return setShowAiMenu(false);
      }

      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setOpenSubmenu(null);

        return setSelectedIndex((selectedIndex) => {
          const direction = event.key === "ArrowDown" ? 1 : -1;
          const newIndex = selectedIndex + direction;

          if (newIndex < -1) return cycleSize - 1;
          if (newIndex >= cycleSize) return 0;

          return newIndex;
        });
      }

      const caretAtEnd =
        event.currentTarget.selectionStart === event.currentTarget.value.length;
      let submenuToOpen: CommandSet | undefined;

      if (withSubmenus && event.key === "Enter") {
        submenuToOpen = selectedItem?.subCommandSet;
      } else if (withSubmenus && event.key === "ArrowRight" && caretAtEnd) {
        submenuToOpen = openSubmenu?.commandSet ?? selectedItem?.subCommandSet;
      }

      if (submenuToOpen) {
        event.preventDefault();
        setSelectedIndex(
          currentItems.findIndex((item) => item.subCommandSet === submenuToOpen),
        );

        return setOpenSubmenu({ commandSet: submenuToOpen, selectedIndex: 0 });
      }

      if (event.key === "Enter") {
        event.preventDefault();

        return handleCommand(selectedItem);
      }
    },
    [currentItems, selectedIndex, openSubmenu, withSubmenus, handleCommand],
  );

  useEffect(() => {
    if (!isEditorReady(editor)) return;

    const handleClose = () => setShowAiMenu(false);
    const observer = new ResizeObserver(() => {
      debouncedUpdateMenuPlacement();
    });

    updateMenuPlacement();
    editor.on("focus", handleClose);
    editor.on("blur", handleClose);
    window.addEventListener("resize", debouncedUpdateMenuPlacement);
    window.addEventListener("scroll", debouncedUpdateMenuPlacement, true);
    observer.observe(editor.view.dom);

    return () => {
      editor.off("focus", handleClose);
      editor.off("blur", handleClose);
      window.removeEventListener("resize", debouncedUpdateMenuPlacement);
      window.removeEventListener("scroll", debouncedUpdateMenuPlacement, true);
      observer.disconnect();
    };
  }, [editor, updateMenuPlacement, debouncedUpdateMenuPlacement]);

  useEffect(() => {
    setShowAiMenu(false);
  }, [location]);
  useEffect(() => {
    if (showAiMenu) {
      resetMenu();
    }
  }, [showAiMenu, resetMenu]);
  useEffect(() => {
    // Focus input when menu opens or command set changes
    requestAnimationFrame(() => {
      inputRef.current?.focus({ preventScroll: true });
    });
  }, [showAiMenu, isLoading, currentItems]);
  useEffect(() => {
    if (!currentItems.length) {
      setSelectedIndex(-1);
    }
    setSelectedIndex(prompt || activeCommandSet !== "main" ? 0 : -1);
    setOpenSubmenu(null);
  }, [prompt, activeCommandSet, currentItems, withSubmenus]);

  if (!showAiMenu) return null;

  return createPortal(
    <div
      style={{
        zIndex: 199,
        position: "absolute",
        top: menuPlacement.top,
        left: menuPlacement.left,
        width: menuPlacement.width,
        pointerEvents: "none",
      }}
    >
      <div
        className={classes.aiMenu}
        style={{ pointerEvents: "auto" }}
        tabIndex={0}
        ref={containerRef}
      >
        <ResultPreview output={output} isLoading={isLoading} />
        <CommandSelector
          selectedIndex={selectedIndex}
          isLoading={isLoading}
          output={output}
          currentItems={currentItems}
          withSubmenus={withSubmenus}
          openSubmenu={openSubmenu}
          handleCommand={handleCommand}
          onSubmenuChange={handleSubmenuChange}
        >
          <TextInput
            aria-label={t("Ask AI")}
            ref={inputRef}
            className={classes.aiInput}
            placeholder="Ask AI..."
            data-autofocus
            value={prompt}
            disabled={isLoading}
            onChange={(e) => setPrompt(e.currentTarget.value)}
            rightSection={
              <ActionIcon
                disabled={!prompt || isLoading}
                variant="filled"
                radius="xl"
                size="sm"
                aria-label={t("Send")}
                onClick={() => handleGenerate()}
              >
                <IconArrowUp size={14} stroke={2.5} />
              </ActionIcon>
            }
            onKeyDown={handleKeyDown}
          />
        </CommandSelector>
      </div>
    </div>,
    document.body,
  );
};

export { EditorAiMenu };
