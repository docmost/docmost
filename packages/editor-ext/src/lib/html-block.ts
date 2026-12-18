import { Node, mergeAttributes } from '@tiptap/core';
import type { Selection } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';

export interface HtmlBlockOptions {
  HTMLAttributes: Record<string, any>;
  view: any;
}

export interface HtmlBlockAttributes {
  htmlBlockId?: string | null;
  revision?: number;
  copyToken?: string | null;
  width?: number | null;
  height?: number | null;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    htmlBlock: {
      insertHtmlBlock: (attributes?: HtmlBlockAttributes) => ReturnType;
    };
  }

  interface EditorEvents {
    openHtmlBlockEditor: Selection;
  }
}

export const HtmlBlock = Node.create<HtmlBlockOptions>({
  name: 'htmlBlock',
  inline: false,
  group: 'block',
  isolating: true,
  atom: true,
  defining: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return {
      HTMLAttributes: {},
      view: null,
    };
  },

  addAttributes() {
    return {
      htmlBlockId: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-html-block-id'),
        renderHTML: (attributes: HtmlBlockAttributes) => ({
          'data-html-block-id': attributes.htmlBlockId,
        }),
      },
      revision: {
        default: 1,
        parseHTML: (element) => {
          const value = Number(element.getAttribute('data-revision'));
          return Number.isSafeInteger(value) && value > 0 ? value : 1;
        },
        renderHTML: (attributes: HtmlBlockAttributes) => ({
          'data-revision': attributes.revision,
        }),
      },
      copyToken: { default: null, rendered: false },
      width: {
        default: null,
        parseHTML: (element) => {
          const width = Number(element.getAttribute('data-width'));
          return Number.isSafeInteger(width) && width > 0 ? width : null;
        },
        renderHTML: (attributes: HtmlBlockAttributes) => ({
          'data-width': attributes.width,
        }),
      },
      height: {
        default: null,
        parseHTML: (element) => {
          const parsed = parseInt(
            element.getAttribute('data-height') ?? '',
            10,
          );
          return Number.isNaN(parsed) ? null : parsed;
        },
        renderHTML: (attributes: HtmlBlockAttributes) => ({
          'data-height': attributes.height,
        }),
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: `div[data-type="${this.name}"]`,
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(
        { 'data-type': this.name },
        this.options.HTMLAttributes,
        HTMLAttributes,
      ),
    ];
  },

  renderText() {
    return '';
  },

  addCommands() {
    return {
      insertHtmlBlock:
        (attrs?: HtmlBlockAttributes) =>
        ({ commands, dispatch, editor, tr }) => {
          // Opening a draft must not replace the selection in the shared document.
          if (!attrs?.htmlBlockId) {
            if (dispatch) editor.emit('openHtmlBlockEditor', tr.selection);
            return true;
          }
          return commands.insertContent({
            type: this.name,
            attrs,
          });
        },
    };
  },

  addNodeView() {
    this.editor.isInitialized = true;

    return ReactNodeViewRenderer(this.options.view);
  },
});
