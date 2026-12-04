import { FC, useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { ColorSelector } from "@/features/editor/components/bubble-menu/color-selector";
import type { ToolbarState } from "../use-toolbar-state";

interface Props {
  editor: Editor | null;
  state: ToolbarState | null;
}

export const ColorGroup: FC<Props> = ({ editor, state }) => {
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen]);

  return (
    <ColorSelector
      editor={editor}
      isOpen={isOpen}
      setIsOpen={setIsOpen}
      disabled={state?.canColor === false}
      tooltipWithinPortal
    />
  );
};
