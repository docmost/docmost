import {
  createContext,
  type ReactNode,
  Suspense,
  useContext,
  useEffect,
  useState,
} from "react";
import type { Editor, NodeViewProps } from "@tiptap/core";
import type { Selection } from "@tiptap/pm/state";
import { ErrorBoundary } from "react-error-boundary";
import type { UploadTarget } from "@docmost/editor-ext";
import { useHtmlBlockAccess } from "../hooks/use-html-block-access";
import { getEditorUploadTarget } from "@/features/editor/utils/upload-target";
import { lazyWithPrefetch } from "@/lib/lazy-prefetch";

const HtmlBlockEditorModal = lazyWithPrefetch(() =>
  import("./html-block-editor-modal").then((module) => ({
    default: module.HtmlBlockEditorModal,
  })),
);

export type HtmlBlockEditSession = {
  editor: Editor;
  target: UploadTarget;
  blockId: string | null;
  revision?: number;
  initialHtml: string;
} & (Pick<NodeViewProps, "getPos"> | { selection: Selection });

const OpenHtmlBlockEditor = createContext<
  ((session: HtmlBlockEditSession) => void) | null
>(null);

export function useOpenHtmlBlockEditor() {
  return useContext(OpenHtmlBlockEditor);
}

// A collaborator can remove the node view while its draft is still open.
export function HtmlBlockEditorProvider({
  editor,
  children,
}: {
  editor: Editor | null;
  children: ReactNode;
}) {
  const [session, setSession] = useState<HtmlBlockEditSession | null>(null);
  const { canEdit } = useHtmlBlockAccess();

  useEffect(() => {
    if (!editor || !canEdit) return;

    const openDraft = (selection: Selection) => {
      const target = getEditorUploadTarget(editor);
      if (!editor.isEditable || !target) return;
      setSession({ editor, target, selection, blockId: null, initialHtml: "" });
    };

    editor.on("openHtmlBlockEditor", openDraft);
    return () => {
      editor.off("openHtmlBlockEditor", openDraft);
    };
  }, [editor, canEdit]);

  const closeEditor = () => {
    setSession(null);
    if (!session.editor.isDestroyed) {
      session.editor.commands.focus(undefined, { scrollIntoView: false });
    }
  };

  return (
    <OpenHtmlBlockEditor.Provider value={setSession}>
      {children}
      {session && (
        <ErrorBoundary fallbackRender={() => null} onError={closeEditor}>
          <Suspense fallback={null}>
            <HtmlBlockEditorModal session={session} onClose={closeEditor} />
          </Suspense>
        </ErrorBoundary>
      )}
    </OpenHtmlBlockEditor.Provider>
  );
}
