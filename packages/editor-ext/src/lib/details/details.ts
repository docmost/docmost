import {
  Node,
  findChildren,
  findParentNode,
  mergeAttributes,
  wrappingInputRule,
} from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { icon, setAttributes } from "../utils";
import { findTextCursor, findVisibleSelection } from "./details.utils";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    details: {
      setDetails: () => ReturnType;
      unsetDetails: () => ReturnType;
      toggleDetails: () => ReturnType;
    };
  }
}

export interface DetailsOptions {
  HTMLAttributes: Record<string, any>;
}

export const Details = Node.create<DetailsOptions>({
  name: "details",
  group: "block",
  content: "detailsSummary detailsContent",
  defining: true,
  isolating: true,
  // @ts-ignore
  allowGapCursor: false,
  addOptions() {
    return {
      HTMLAttributes: {},
    };
  },

  addAttributes() {
    return {
      open: {
        default: false,
        parseHTML: (e) => e.getAttribute("open"),
        renderHTML: (a) => (a.open ? { open: "" } : {}),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "details",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      "details",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes),
      0,
    ];
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = document.createElement("div");
      const btn = document.createElement("button");
      const ico = document.createElement("div");
      const div = document.createElement("div");
      let current = node;
      let wasEditable = editor.isEditable;

      for (const [key, value] of Object.entries(
        mergeAttributes(this.options.HTMLAttributes),
      )) {
        if (value !== undefined && value !== null) {
          dom.setAttribute(key, value);
        }
      }

      dom.setAttribute("data-type", this.name);
      btn.setAttribute("data-type", `${this.name}Button`);
      div.setAttribute("data-type", `${this.name}Container`);

      const syncOpen = () => {
        if (current.attrs.open) {
          dom.setAttribute("open", "true");
        } else {
          dom.removeAttribute("open");
        }
      };

      if (editor.isEditable) {
        syncOpen();
      }

      // switching to editing redraws nothing, so drop the open state kept while viewing
      const onEditorUpdate = () => {
        if (editor.isEditable === wasEditable) return;
        wasEditable = editor.isEditable;
        if (wasEditable) syncOpen();
      };
      editor.on("update", onEditorUpdate);

      ico.innerHTML = icon("right-line");
      btn.addEventListener("click", () => {
        const open = !dom.hasAttribute("open");

        if (!editor.isEditable) {
          // In readonly mode,  toggle the 'open' attribute without updating the document state.
          if (open) {
            dom.setAttribute("open", "true");
          } else {
            dom.removeAttribute("open");
          }
        } else {
          setAttributes(editor, getPos, { ...current.attrs, open });
        }

        if (
          open &&
          !window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ) {
          div
            .querySelector(':scope > [data-type="detailsContent"]')
            ?.animate(
              [
                { opacity: 0, transform: "translateY(-4px)" },
                { opacity: 1, transform: "none" },
              ],
              { duration: 180, easing: "ease-out" },
            );
        }
      });

      btn.append(ico);
      dom.append(btn);
      dom.append(div);
      return {
        dom,
        contentDOM: div,
        update: (updatedNode) => {
          if (updatedNode.type !== this.type) {
            return false;
          }
          current = updatedNode;
          if (!editor.isEditable) return true;
          syncOpen();
          return true;
        },
        destroy: () => {
          editor.off("update", onEditorUpdate);
        },
      };
    };
  },

  addCommands() {
    return {
      setDetails: () => {
        return ({ state, chain }) => {
          const range = state.selection.$from.blockRange(state.selection.$to);
          if (!range) {
            return false;
          }

          const slice = state.doc.slice(range.start, range.end);

          if (slice.content.firstChild.type.name === "detailsSummary")
            return false;

          if (
            !state.schema.nodes.detailsContent.contentMatch.matchFragment(
              slice.content,
            )
          ) {
            return false;
          }

          return chain()
            .insertContentAt(
              {
                from: range.start,
                to: range.end,
              },
              {
                type: this.name,
                attrs: {
                  open: true,
                },
                content: [
                  {
                    type: "detailsSummary",
                  },
                  {
                    type: "detailsContent",
                    content: slice.toJSON()?.content ?? [],
                  },
                ],
              },
            )
            .setTextSelection(range.start + 2)
            .run();
        };
      },

      unsetDetails: () => {
        return ({ state, chain }) => {
          const parent = findParentNode((node) => node.type === this.type)(
            state.selection,
          );
          if (!parent) {
            return false;
          }

          const summary = findChildren(
            parent.node,
            (node) => node.type.name === "detailsSummary",
          );
          const content = findChildren(
            parent.node,
            (node) => node.type.name === "detailsContent",
          );
          if (!summary.length || !content.length) {
            return false;
          }

          const range = {
            from: parent.pos,
            to: parent.pos + parent.node.nodeSize,
          };
          const defaultType = state.doc.resolve(range.from).parent.type
            .contentMatch.defaultType;
          return chain()
            .insertContentAt(range, [
              defaultType?.create(null, summary[0].node.content).toJSON(),
              ...(content[0].node.content.toJSON() ?? []),
            ])
            .setTextSelection(range.from + 1)
            .run();
        };
      },

      toggleDetails: () => {
        return ({ state, chain }) => {
          const node = findParentNode((node) => node.type === this.type)(
            state.selection,
          );
          if (node) {
            return chain().unsetDetails().run();
          } else {
            return chain().setDetails().run();
          }
        };
      },
    };
  },

  addInputRules() {
    return [
      wrappingInputRule({
        find: /^:::details\s$/,
        type: this.type,
      }),
    ];
  },

  addKeyboardShortcuts() {
    return {
      "Mod-Alt-d": () => this.editor.commands.toggleDetails(),
    };
  },

  addProseMirrorPlugins() {
    const editor = this.editor;
    return [
      // Enter and typing in a hidden body would edit text no one can see
      new Plugin({
        key: new PluginKey("detailsSelection"),
        appendTransaction(_transactions, oldState, newState) {
          if (!editor.isEditable) return null;
          // only a pure selection move, such as an arrow key, has a direction
          const previousHead =
            oldState.doc === newState.doc ? oldState.selection.head : null;
          // keys from such a cursor would skip the toggle's own rules
          const cursor = findTextCursor(newState.selection);
          const next =
            findVisibleSelection(
              newState,
              cursor ?? newState.selection,
              previousHead,
            ) ?? cursor;
          return next ? newState.tr.setSelection(next) : null;
        },
      }),
      // the innermost toggle holding the selection shows its outline while editing
      new Plugin({
        key: new PluginKey("detailsFocus"),
        props: {
          decorations: (state) => {
            if (!editor.isEditable) return DecorationSet.empty;
            const parent = findParentNode((node) => node.type === this.type)(
              state.selection,
            );
            if (!parent) return DecorationSet.empty;
            return DecorationSet.create(state.doc, [
              Decoration.node(
                parent.pos,
                parent.pos + parent.node.nodeSize,
                { class: "has-focus" },
              ),
            ]);
          },
        },
      }),
    ];
  },
});
