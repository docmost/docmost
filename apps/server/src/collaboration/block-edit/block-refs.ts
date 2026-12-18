import { createHash } from 'crypto';
import type { JSONContent } from '@tiptap/core';
import { getDocumentSchema } from '../../common/helpers/prosemirror/schema';
import type { MarkType, Node, NodeType, Schema } from '@tiptap/pm/model';
import { tiptapExtensions } from '../collaboration.util';
import {
  checkInlineMarkRuns,
  normalizeInlineMarks,
} from './block-inline-marks';

export const BLOCK_REF_CONTAINERS: ReadonlySet<string> = new Set([
  'doc',
  'bulletList',
  'orderedList',
  'taskList',
  'table',
  'blockquote',
  'callout',
  'columns',
  'column',
  'details',
  'detailsContent',
  'tabs',
  'tab',
  'tabPanel',
  'transclusionSource',
]);

export type BlockRefEntry = { ref: string; node: Node; path: number[] };

export type BlockRefIndex = {
  byRef: Map<string, BlockRefEntry>;
  byNode: Map<Node, string>;
};

const revisions = new WeakMap<Node, string>();

function checkAttributes(
  type: NodeType | MarkType,
  attrs: unknown,
  legacyMark = false,
) {
  if (attrs == null || (legacyMark && attrs === true)) return;
  if (typeof attrs !== 'object' || Array.isArray(attrs)) {
    throw new RangeError(`Invalid attributes on ${type.name}.`);
  }
  for (const [name, value] of Object.entries(attrs)) {
    if (
      value != null &&
      !Object.prototype.hasOwnProperty.call(type.spec.attrs ?? {}, name)
    ) {
      throw new RangeError(`Unsupported attribute "${name}" on ${type.name}.`);
    }
  }
}

function checkedMarkType(
  mark: NonNullable<JSONContent['marks']>[number],
  schema: Schema,
) {
  const type = schema.marks[mark.type];
  if (!type) throw new RangeError(`Unsupported mark type "${mark.type}".`);
  checkAttributes(type, mark.attrs, true);
  return type;
}

// Node.fromJSON fills defaults and silently drops unrecognized attributes.
function checkedJson(
  node: JSONContent,
  schema: Schema,
  elementMarks: { stored: boolean; normalize: boolean },
): JSONContent {
  const type = schema.nodes[node.type];
  if (!type) throw new RangeError(`Unsupported node type "${node.type}".`);
  if (
    type.isText &&
    typeof node.text === 'string' &&
    /\p{Surrogate}/u.test(node.text)
  )
    throw new RangeError('Text contains an incomplete Unicode character.');
  checkAttributes(type, node.attrs);
  if (
    (node.marks != null && !Array.isArray(node.marks)) ||
    (node.content != null && !Array.isArray(node.content)) ||
    (!type.isText && node.text != null)
  ) {
    throw new RangeError(`Invalid structure for ${type.name}.`);
  }
  for (const mark of node.marks ?? []) checkedMarkType(mark, schema);
  // The legacy collaboration loader drops known marks on XML elements.
  if (!type.isText && node.marks?.length) {
    if (elementMarks.stored) {
      node = { ...node };
      delete node.marks;
    } else {
      elementMarks.normalize = true;
    }
  }
  if (type.isText && node.content?.length) {
    throw new RangeError('Text cannot contain child nodes.');
  }
  // Yjs omits null element attributes, so schema defaults also apply on a stored-page read.
  let attrs = node.attrs;
  let defaultsOnly = true;
  for (const [key, value] of Object.entries(attrs ?? {})) {
    const defaultValue = type.spec.attrs?.[key]?.default;
    if (value === null && defaultValue != null) {
      if (attrs === node.attrs) attrs = { ...attrs };
      delete attrs[key];
    } else if (!Object.is(value, defaultValue)) {
      defaultsOnly = false;
    }
  }
  // ProseMirror shares a node type's default attributes when they are omitted.
  if (attrs && defaultsOnly && !type.hasRequiredAttrs()) attrs = undefined;
  let content = node.content;
  node.content?.forEach((child, i) => {
    const checked = checkedJson(child, schema, elementMarks);
    if (checked !== child) {
      if (content === node.content) content = [...content];
      content[i] = checked;
    }
  });
  return attrs === node.attrs && content === node.content
    ? node
    : { ...node, attrs, content };
}

function checkedNode(
  json: JSONContent,
  schema: Schema,
  omitStoredElementMarks = false,
): Node {
  const elementMarks = { stored: omitStoredElementMarks, normalize: false };
  const node = schema.nodeFromJSON(checkedJson(json, schema, elementMarks));
  // A new page has an empty Y.XmlFragment until its first edit.
  if (node.type !== schema.topNodeType || node.childCount > 0) node.check();
  return elementMarks.normalize ? normalizeInlineMarks(node) : node;
}

function documentSchema(json: JSONContent) {
  const schema = getDocumentSchema(tiptapExtensions);
  if (json?.type !== schema.topNodeType.name) {
    throw new RangeError('Expected a page document.');
  }
  return schema;
}

export function validateLegacyPageJson(json: JSONContent): void {
  checkedNode(json, documentSchema(json), true);
}

export function validateStoredContentForEdit(
  json: JSONContent,
  hasStoredYdoc: boolean,
): void {
  if (!hasStoredYdoc || json.marks?.length) {
    editableDocument(json);
    return;
  }
  // Native Yjs owns the page. Only compare mark runs around stored elements.
  const schema = getDocumentSchema(tiptapExtensions);
  function check(node: JSONContent) {
    if (!Array.isArray(node?.content)) return;
    const marked = node.content.filter(
      (child) =>
        child?.type !== 'text' &&
        Array.isArray(child?.marks) &&
        child.marks.length,
    );
    if (marked.length) {
      const types = new Set(
        marked.flatMap((child) => child.marks.map((mark) => mark.type)),
      );
      checkInlineMarkRuns(
        node.content.map((child) => ({
          type: child?.type,
          marks: Array.isArray(child?.marks)
            ? child.marks
                .filter((mark) => types.has(mark.type))
                .map((mark) => checkedMarkType(mark, schema).create(mark.attrs))
            : [],
        })),
      );
    }
    node.content.forEach(check);
  }
  check(json);
}

export function editableNode(json: JSONContent, schema: Schema): Node {
  return checkedNode(json, schema);
}

export function editableDocument(json: JSONContent): Node {
  return editableNode(json, documentSchema(json));
}

export function pageRevision(doc: Node): string {
  const previous = revisions.get(doc);
  if (previous) return previous;
  const canonical = JSON.stringify(doc.toJSON(), (_key, value) => {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      return value;
    }
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((k) => [k, value[k]]),
    );
  });
  const revision = `v1-${createHash('sha256').update(canonical).digest('base64url')}`;
  revisions.set(doc, revision);
  return revision;
}

export function computeBlockRefs(doc: Node): BlockRefIndex {
  const byRef = new Map<string, BlockRefEntry>();
  const byNode = new Map<Node, string>();

  const walk = (parent: Node, parentPath: number[]) => {
    if (!BLOCK_REF_CONTAINERS.has(parent.type.name)) return;

    parent.forEach((child, _offset, index) => {
      const path = [...parentPath, index];
      const ref = `b${(byRef.size + 1).toString(36)}`;
      byRef.set(ref, { ref, node: child, path });
      byNode.set(child, ref);

      walk(child, path);
    });
  };

  walk(doc, []);
  return { byRef, byNode };
}
