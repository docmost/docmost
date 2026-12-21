import { folderViewAttribute, normalizeFolderView, type FolderView } from '../folder-view';
import { Node, mergeAttributes } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import {
  cloudProviderAttribute,
  sanitizeCloudItemId,
  sanitizeCloudStorageUrl,
  type CloudFolderAttributes,
} from './cloud-storage';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    cloudFolder: {
      setCloudFolder: (attributes: Omit<CloudFolderAttributes, 'view'> & { view?: FolderView }) => ReturnType;
    };
  }
}

export const CloudFolder = Node.create<{ HTMLAttributes: Record<string, any>; view: any }>({
  name: 'cloudFolder',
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
      itemId: {
        default: '',
        parseHTML: (element: HTMLElement) =>
          sanitizeCloudItemId(element.getAttribute('data-item-id'), element.getAttribute('data-provider')),
        renderHTML: (attrs: CloudFolderAttributes) => ({
          'data-item-id': sanitizeCloudItemId(attrs.itemId, attrs.provider),
        }),
      },
      name: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-name')?.slice(0, 1024) ?? '',
        renderHTML: (attrs: CloudFolderAttributes) => ({
          'data-name': typeof attrs.name === 'string' ? attrs.name.slice(0, 1024) : '',
        }),
      },
      webUrl: {
        default: '',
        parseHTML: (element: HTMLElement) =>
          sanitizeCloudStorageUrl(
            element.getAttribute('data-web-url'),
            element.getAttribute('data-provider'),
          ),
        renderHTML: (attrs: CloudFolderAttributes) => ({
          'data-web-url': sanitizeCloudStorageUrl(attrs.webUrl, attrs.provider),
        }),
      },
      view: folderViewAttribute,
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="cloudFolder"]' }];
  },
  renderHTML({ node, HTMLAttributes }) {
    const href =
      sanitizeCloudItemId(node.attrs.itemId, node.attrs.provider) &&
      sanitizeCloudStorageUrl(node.attrs.webUrl, node.attrs.provider);
    const name = typeof node.attrs.name === 'string' ? node.attrs.name : '';
    return [
      'div',
      mergeAttributes({ 'data-type': this.name }, this.options.HTMLAttributes, HTMLAttributes),
      href ? ['a', { href, target: '_blank', rel: 'noopener noreferrer' }, name || href] : name,
    ];
  },
  renderText({ node }) {
    return (
      (typeof node.attrs.name === 'string' && node.attrs.name) ||
      sanitizeCloudStorageUrl(node.attrs.webUrl, node.attrs.provider)
    );
  },
  addCommands() {
    return {
      setCloudFolder:
        (attrs) =>
        ({ commands }) => {
          const itemId = sanitizeCloudItemId(attrs.itemId, attrs.provider);
          const webUrl = sanitizeCloudStorageUrl(attrs.webUrl, attrs.provider);
          if (!itemId || !webUrl) return false;
          return commands.insertContent({
            type: this.name,
            attrs: { ...attrs, itemId, webUrl, view: normalizeFolderView(attrs.view) },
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
