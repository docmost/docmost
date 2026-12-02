import { FC, useEffect, useState } from "react";
import type { Editor } from "@tiptap/react";
import { TextAlignmentSelector } from "@/features/editor/components/bubble-menu/text-alignment-selector";
import type { ToolbarState } from "../use-toolbar-state";

interface Props {
  editor: Editor | null;
  state: ToolbarState | null;
}

export const AlignmentGroup: FC<Props> = ({ editor, state }) => {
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
    <TextAlignmentSelector
      editor={editor}
      isOpen={isOpen}
      setIsOpen={setIsOpen}
      disabled={state?.canAlign === false}
      tooltipWithinPortal
    />
  );
};
