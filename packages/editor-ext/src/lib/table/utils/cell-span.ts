import type { Attribute } from '@tiptap/core';

// browsers stop at the same limits
const MAX_SPANS = { colspan: 1000, rowspan: 65534 };
type SpanName = keyof typeof MAX_SPANS;

export function parseCellSpan(name: SpanName, value: unknown): number {
  const span = parseInt(value as string, 10) || 1;
  return Math.min(Math.max(span, 1), MAX_SPANS[name]);
}

export function isCellSpan(name: SpanName, value: unknown): value is number {
  return value === parseCellSpan(name, value);
}

export function cellSpanAttribute(name: SpanName): Attribute {
  return {
    default: 1,
    parseHTML: (element) => parseCellSpan(name, element.getAttribute(name)),
  };
}
