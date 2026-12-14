import { validate as isValidUUID } from 'uuid';
import { getSchema, JSONContent } from '@tiptap/core';
import type { HtmlBlockAttributes } from '@docmost/editor-ext';
import { Schema } from '@tiptap/pm/model';
import { tiptapExtensions } from '../../../collaboration/collaboration.util';
import {
  HTML_BLOCK_EXPORT_LANGUAGE,
  HTML_BLOCK_IMPORT_MAX_PER_PAGE,
  HTML_BLOCK_MAX_BYTES,
} from './html-block.constants';

const HTML_BLOCK_TYPE = 'htmlBlock';

let importSchema: Schema | null = null;

export function getHtmlBlockIds(json: unknown): string[] {
  const ids = new Set<string>();

  const walk = (node: any) => {
    if (!node || typeof node !== 'object') return;
    if (node.type === HTML_BLOCK_TYPE) {
      const id = node.attrs?.htmlBlockId;
      if (id && isValidUUID(id)) ids.add(id);
    }
    if (Array.isArray(node.content)) node.content.forEach(walk);
  };

  walk(json);
  return [...ids];
}

export function replaceHtmlBlockIds<T>(json: T, idMap: Map<string, string>): T {
  const walk = (node: any): any => {
    if (!node || typeof node !== 'object') return node;
    const copy = { ...node };
    if (node.type === HTML_BLOCK_TYPE && node.attrs) {
      const mapped = idMap.get(node.attrs.htmlBlockId);
      copy.attrs = { ...node.attrs };
      if (mapped) {
        copy.attrs.htmlBlockId = mapped;
        // A copy starts at the schema's default revision.
        delete copy.attrs.revision;
        delete copy.attrs.copyToken;
      }
    }
    if (Array.isArray(node.content)) copy.content = node.content.map(walk);
    return copy;
  };

  return walk(json);
}

export function mapHtmlBlocks<T>(
  json: T,
  replace: (attrs: HtmlBlockAttributes) => JSONContent | null,
): T {
  const walk = (node: any): any => {
    if (!node || typeof node !== 'object') return node;
    if (node.type === HTML_BLOCK_TYPE) return replace(node.attrs ?? {});
    if (!Array.isArray(node.content)) return node;
    return { ...node, content: node.content.map(walk).filter(Boolean) };
  };
  return walk(json) ?? json;
}

function htmlCodeBlock(text: string, language = 'html'): JSONContent {
  const code: JSONContent = { type: 'codeBlock', attrs: { language } };
  if (text) code.content = [{ type: 'text', text }];
  return code;
}

export function replaceHtmlBlocksWithCode<T>(
  json: T,
  contents: Map<string, string>,
  options?: { language?: string },
): T {
  return mapHtmlBlocks(json, ({ htmlBlockId }) => {
    const text = contents.get(htmlBlockId);
    return text === undefined ? null : htmlCodeBlock(text, options?.language);
  });
}

function isImportedHtmlBlockCode(node: any): boolean {
  return (
    node?.type === 'codeBlock' &&
    node.attrs?.language === HTML_BLOCK_EXPORT_LANGUAGE
  );
}

function hasImportedHtmlBlocks(node: any): boolean {
  if (!node || typeof node !== 'object') return false;
  if (node.type === HTML_BLOCK_TYPE || isImportedHtmlBlockCode(node)) {
    return true;
  }
  return (
    Array.isArray(node.content) && node.content.some(hasImportedHtmlBlocks)
  );
}

type ImportedBlockFiles = Map<
  string,
  { content: string; width?: number; height?: number }
>;

function takeLinkedBlock(node: JSONContent, files: ImportedBlockFiles) {
  if (
    !files?.size ||
    node?.type !== 'paragraph' ||
    node.content?.length !== 1
  ) {
    return;
  }
  const [text] = node.content;
  if (text.type !== 'text') return;
  const href = text.marks?.find((mark) => mark.type === 'link')?.attrs?.href;
  const file = files.get(href);
  // Each exported file represents one block, even if its link is repeated.
  if (file) files.delete(href);
  return file;
}

export function convertImportedHtmlBlocks<T>(
  json: T,
  options: {
    allowed: boolean;
    generateId: () => string;
    files?: ImportedBlockFiles;
  },
): { json: T; blocks: { id: string; content: string }[] } {
  if (!options.files?.size && !hasImportedHtmlBlocks(json)) {
    return { json, blocks: [] };
  }

  const files = options.files && new Map(options.files);
  const schema = options.allowed
    ? (importSchema ??= getSchema(tiptapExtensions))
    : null;
  const htmlBlockType = schema?.nodes[HTML_BLOCK_TYPE];
  const codeBlockType = schema?.nodes.codeBlock;
  const blocks: { id: string; content: string }[] = [];
  const asHtmlCode = (code: any) => ({
    ...code,
    attrs: { ...code.attrs, language: 'html' },
  });

  const walk = (node: any): any => {
    if (!Array.isArray(node?.content)) return node;
    let match = schema?.nodes[node.type]?.contentMatch ?? null;
    const children: any[] = [];
    const converted: { index: number; id: string; code: any }[] = [];
    let changed = false;
    let dropped = false;

    for (const child of node.content) {
      // an imported htmlBlock points at a block the new page does not own
      if (child?.type === HTML_BLOCK_TYPE) {
        changed = dropped = true;
        continue;
      }

      const file = takeLinkedBlock(child, files);
      if (file || isImportedHtmlBlockCode(child)) {
        changed = true;
        const code = file ? htmlCodeBlock(file.content) : child;
        const next =
          blocks.length < HTML_BLOCK_IMPORT_MAX_PER_PAGE
            ? (match?.matchType(htmlBlockType) ?? null)
            : null;
        const content: string =
          file?.content ??
          (next
            ? (child.content ?? [])
                .map((text: any) => text?.text ?? '')
                .join('')
            : '');
        // Postgres text columns cannot store NUL
        const storable =
          (file !== undefined || content !== '') &&
          !content.includes('\u0000') &&
          Buffer.byteLength(content, 'utf8') <= HTML_BLOCK_MAX_BYTES;
        if (next && storable) {
          const id = options.generateId();
          blocks.push({ id, content });
          converted.push({ index: children.length, id, code });
          children.push({
            type: HTML_BLOCK_TYPE,
            attrs: {
              htmlBlockId: id,
              width: file?.width ?? null,
              height: file?.height ?? null,
            },
          });
          match = next;
        } else {
          children.push(asHtmlCode(code));
          match = match?.matchType(codeBlockType) ?? null;
        }
        continue;
      }

      const walked = walk(child);
      if (walked !== child) changed = true;
      children.push(walked);
      const childType = schema?.nodes[child?.type];
      match = childType ? (match?.matchType(childType) ?? null) : null;
    }

    if (!changed) return node;
    // a container needs a block after the drop, and a doc needs one before its footnotes
    if (dropped && !children.some((child) => child?.type !== 'footnotes')) {
      children.unshift({ type: 'paragraph' });
    }
    // if the rebuilt content does not fit the parent, all its candidates stay code
    if (converted.length > 0 && !match?.validEnd) {
      const reverted = new Set(converted.map(({ id }) => id));
      for (const { index, code } of converted) {
        children[index] = asHtmlCode(code);
      }
      for (let i = blocks.length - 1; i >= 0; i--) {
        if (reverted.has(blocks[i].id)) blocks.splice(i, 1);
      }
    }
    return { ...node, content: children };
  };

  return { json: walk(json), blocks };
}

export function isHtmlBlocksEnabled(input: {
  settings: unknown;
  disabledOnServer: boolean;
}): boolean {
  const settings = input.settings as Record<string, any> | null;
  return !input.disabledOnServer && settings?.htmlBlocks?.enabled === true;
}

export function canAuthorHtmlBlocks(input: {
  settings: unknown;
  licensed: boolean;
  disabledOnServer: boolean;
}): boolean {
  return input.licensed && isHtmlBlocksEnabled(input);
}
