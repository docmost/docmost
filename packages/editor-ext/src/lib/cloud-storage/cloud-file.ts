import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  cloudDimension,
  cloudProviderAttribute,
  isCloudStorageProvider,
  sanitizeCloudFileItems,
  type CloudFileAttributes,
} from './cloud-storage';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    cloudFile: {
      setCloudFile: (
        attributes: Partial<CloudFileAttributes> & Pick<CloudFileAttributes, 'provider'>,
      ) => ReturnType;
    };
  }
}

export const CloudFile = Node.create<{ HTMLAttributes: Record<string, any>; view: any }>({
  name: 'cloudFile',
  group: 'block',
  atom: true,
  isolating: true,
  defining: true,
  draggable: true,
  addOptions() {
    return { HTMLAttributes: {}, view: null };
  },
  addAttributes() {
    return {
      provider: cloudProviderAttribute,
      items: {
        default: [],
        parseHTML: (element: HTMLElement) => {
          try {
            return sanitizeCloudFileItems(
              JSON.parse(element.getAttribute('data-items') ?? '[]'),
              element.getAttribute('data-provider'),
            );
          } catch {
            return [];
          }
        },
        renderHTML: (attrs: CloudFileAttributes) => ({
          'data-items': JSON.stringify(sanitizeCloudFileItems(attrs.items, attrs.provider)),
        }),
      },
      width: {
        default: 800,
        parseHTML: (element: HTMLElement) => cloudDimension(element.getAttribute('width'), 800),
        renderHTML: (attrs: CloudFileAttributes) => ({ width: cloudDimension(attrs.width, 800) }),
      },
      height: {
        default: 600,
        parseHTML: (element: HTMLElement) => cloudDimension(element.getAttribute('height'), 600),
        renderHTML: (attrs: CloudFileAttributes) => ({ height: cloudDimension(attrs.height, 600) }),
      },
      align: {
        default: 'left',
        parseHTML: (element: HTMLElement) => {
          const value = element.getAttribute('data-align');
          return value === 'center' || value === 'right' ? value : 'left';
        },
        renderHTML: (attrs: CloudFileAttributes) => ({ 'data-align': attrs.align }),
      },
      pendingKey: { default: null, rendered: false },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="cloudFile"]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    return [
      'div',
      mergeAttributes({ 'data-type': this.name }, this.options.HTMLAttributes, HTMLAttributes),
      ...sanitizeCloudFileItems(node.attrs.items, node.attrs.provider).map((item) => [
        'p',
        ['a', { href: item.webUrl, target: '_blank', rel: 'noopener noreferrer' }, item.name || item.webUrl],
      ]),
    ];
  },
  renderText({ node }) {
    return sanitizeCloudFileItems(node.attrs.items, node.attrs.provider)
      .map((item) => item.name || item.webUrl)
      .join('\n');
  },
  addCommands() {
    return {
      setCloudFile:
        (attrs) =>
        ({ commands }) => {
          if (!isCloudStorageProvider(attrs.provider)) return false;
          return commands.insertContent({
            type: this.name,
            attrs: { ...attrs, items: sanitizeCloudFileItems(attrs.items, attrs.provider) },
          });
        },
    };
  },
  addNodeView() {
    if (!this.options.view) return null;
    this.editor.isInitialized = true;
    return ReactNodeViewRenderer(this.options.view);
  },
});
