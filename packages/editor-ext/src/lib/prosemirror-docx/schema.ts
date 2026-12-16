import { getNotionViewFallback } from '../base-embed/notion-view-fallback';
import { sanitizeCloudFileItems, sanitizeCloudStorageUrl, sanitizeCloudItemId } from '../cloud-storage/cloud-storage';
import {
  BuilderElement,
  CheckBoxUtil,
  ExternalHyperlink,
  FootnoteReferenceRun,
  HeadingLevel,
  Paragraph,
  ShadingType,
  TextRun,
} from 'docx';
import { Node } from 'prosemirror-model';
import { sanitizeIntegrationUrl } from '../integration-link/integration-link';
import { sanitizeLinkPreviewUrl } from '../link-preview/link-preview';
import { getFileNameFromUrl } from '../media-utils';
import { sanitizeMicrosoftFileItems } from '../microsoft/microsoft-file';
import { sanitizeMicrosoftFolderUrl } from '../microsoft/microsoft-folder';
import { isInternalFileUrl } from '../utils';
import {
  DocxSerializerAsync,
  MarkSerializer,
  NodeSerializerAsync,
  OptionsAsync,
} from './serializer';
import { writeDocx } from './utils';

export type DocxImageResolver = OptionsAsync['getImageBuffer'];

// docx requires a 6-digit hex color (no leading #). Convert #rgb, #rrggbb,
// and rgb()/rgba() inputs to 6-digit hex; return undefined for anything else
// (named colors, hsl, etc.) so the caller omits the color rather than letting
// docx throw "Invalid hex value".
function toDocxColor(input?: string): string | undefined {
  if (!input) return undefined;
  const value = input.trim().toLowerCase();
  const hex = value.startsWith('#') ? value.slice(1) : value;
  if (/^[0-9a-f]{6}$/.test(hex)) return hex;
  if (/^[0-9a-f]{3}$/.test(hex)) {
    return hex
      .split('')
      .map((ch) => ch + ch)
      .join('');
  }
  const rgb = value.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgb) {
    const channel = (n: string) =>
      Math.max(0, Math.min(255, parseInt(n, 10)))
        .toString(16)
        .padStart(2, '0');
    return channel(rgb[1]) + channel(rgb[2]) + channel(rgb[3]);
  }
  return undefined;
}

// Images and diagrams embed via the image resolver, at the node's width and alignment.
const renderImage: NodeSerializerAsync[string] = async (state, node) => {
  const src = node.attrs?.src || node.attrs?.attachmentId;
  if (src) {
    try {
      await state.image(src, node.attrs?.width, node.attrs?.align);
    } catch {
      // Unrenderable/missing image: skip rather than fail the whole export.
    }
  }
  state.closeBlock(node);
};

// Non-embeddable media render as a labelled line.
const renderFileLine: NodeSerializerAsync[string] = (state, node) => {
  const src = node.attrs?.src || node.attrs?.url;
  const label =
    node.attrs?.name ||
    (isInternalFileUrl(src) ? getFileNameFromUrl(src) : src) ||
    'attachment';
  state.text(label);
  state.closeBlock(node);
};

const renderEmbedLine: NodeSerializerAsync[string] = (state, node) => {
  const label = node.attrs?.src || node.attrs?.url || 'embed';
  state.text(label);
  state.closeBlock(node);
};

const renderIntegrationMention: NodeSerializerAsync[string] = (state, node) => {
  const url = sanitizeIntegrationUrl(node.attrs?.url);
  if (!url) return;
  state.current.push(
    new ExternalHyperlink({
      link: url,
      children: [new TextRun({ text: url, style: 'Hyperlink' })],
    }),
  );
};

const renderIntegrationCard: NodeSerializerAsync[string] = async (
  state,
  node,
  parent,
  index,
) => {
  await renderIntegrationMention(state, node, parent, index);
  state.closeBlock(node);
};

const renderLinkMention: NodeSerializerAsync[string] = (state, node) => {
  const url = sanitizeLinkPreviewUrl(node.attrs?.url);
  if (!url) return;
  const title =
    typeof node.attrs?.title === 'string' ? node.attrs.title.trim() : '';
  state.current.push(
    new ExternalHyperlink({
      link: url,
      children: [new TextRun({ text: title || url, style: 'Hyperlink' })],
    }),
  );
};

const renderLinkCard: NodeSerializerAsync[string] = async (
  state,
  node,
  parent,
  index,
) => {
  await renderLinkMention(state, node, parent, index);
  state.closeBlock(node);
};

const renderMicrosoftFolder: NodeSerializerAsync[string] = (state, node) => {
  const url = sanitizeMicrosoftFolderUrl(node.attrs?.webUrl);
  const name = typeof node.attrs?.name === 'string' ? node.attrs.name : '';
  if (url) {
    state.current.push(
      new ExternalHyperlink({
        link: url,
        children: [new TextRun({ text: name || url, style: 'Hyperlink' })],
      }),
    );
  } else {
    state.text(name);
  }
  state.closeBlock(node);
};

const renderMicrosoftFile: NodeSerializerAsync[string] = (state, node) => {
  for (const item of sanitizeMicrosoftFileItems(node.attrs?.items)) {
    state.current.push(
      new ExternalHyperlink({
        link: item.webUrl,
        children: [
          new TextRun({ text: item.name || item.webUrl, style: 'Hyperlink' }),
        ],
      }),
    );
    state.closeBlock(node);
  }
};

// Word's checkbox content control. docx's CheckBox writes the glyph as a w:sym, which other
// readers misdraw, so it goes in as text the way Word writes it.
function createCheckBox(checked: boolean) {
  return new BuilderElement({
    name: 'w:sdt',
    children: [
      new BuilderElement({ name: 'w:sdtPr', children: [new CheckBoxUtil({ checked })] }),
      new BuilderElement({
        name: 'w:sdtContent',
        children: [new TextRun({ text: checked ? '☒' : '☐', font: 'MS Gothic' })],
      }),
    ],
  });
}

export const defaultAsyncNodes: NodeSerializerAsync = {
  text(state, node) {
    state.text(node.text ?? '');
  },
  async paragraph(state, node) {
    await state.renderInline(node);
    state.closeBlock(node);
  },
  async heading(state, node) {
    await state.renderInline(node);
    const heading = [
      HeadingLevel.HEADING_1,
      HeadingLevel.HEADING_2,
      HeadingLevel.HEADING_3,
      HeadingLevel.HEADING_4,
      HeadingLevel.HEADING_5,
      HeadingLevel.HEADING_6,
    ][(node.attrs.level ?? 1) - 1];
    state.closeBlock(node, { heading });
  },
  async blockquote(state, node) {
    await state.renderContent(node, { style: 'IntenseQuote' });
  },
  async codeBlock(state, node) {
    await state.renderContent(node);
    state.closeBlock(node);
  },
  horizontalRule(state, node) {
    state.closeBlock(node, { thematicBreak: true });
    state.closeBlock(node);
  },
  hardBreak(state) {
    state.addRunOptions({ break: 1 });
  },
  async bulletList(state, node) {
    await state.renderList(node, 'bullets');
  },
  async orderedList(state, node) {
    await state.renderList(node, 'numbered');
  },
  async listItem(state, node) {
    await state.renderListItem(node);
  },
  async taskList(state, node) {
    await state.renderList(node, 'tasks');
  },
  async taskItem(state, node) {
    if (state.currentNumbering) {
      state.addParagraphOptions({ numbering: state.currentNumbering });
    }
    // a checkbox content control, which the reader can tick in Word
    state.current.push(createCheckBox(Boolean(node.attrs?.checked)));
    state.text(' ');
    await state.renderContent(node);
  },
  async table(state, node) {
    await state.table(node);
  },
  // Docmost stores LaTeX in attrs.text.
  mathInline(state, node) {
    state.math(node.attrs?.text ?? '', { inline: true });
  },
  mathBlock(state, node) {
    state.math(node.attrs?.text ?? '', { inline: false, numbered: false });
    state.closeBlock(node);
  },
  image: renderImage,
  drawio: renderImage,
  excalidraw: renderImage,
  video: renderFileLine,
  audio: renderFileLine,
  pdf: renderFileLine,
  attachment: renderFileLine,
  embed: renderEmbedLine,
  youtube: renderEmbedLine,
  integrationCard: renderIntegrationCard,
  integrationMention: renderIntegrationMention,
  linkCard: renderLinkCard,
  linkMention: renderLinkMention,
  microsoftFolder: renderMicrosoftFolder,
  microsoftFile: renderMicrosoftFile,
  cloudFile(state, node) {
    for (const item of sanitizeCloudFileItems(node.attrs?.items, node.attrs?.provider)) {
      state.current.push(new ExternalHyperlink({ link: item.webUrl, children: [new TextRun({ text: item.name || item.webUrl, style: 'Hyperlink' })] }));
      state.closeBlock(node);
    }
  },
  cloudFolder(state, node) {
    const url = sanitizeCloudItemId(node.attrs?.itemId, node.attrs?.provider) && sanitizeCloudStorageUrl(node.attrs?.webUrl, node.attrs?.provider);
    const name = typeof node.attrs?.name === 'string' ? node.attrs.name : '';
    if (url) state.current.push(new ExternalHyperlink({ link: url, children: [new TextRun({ text: name || url, style: 'Hyperlink' })] }));
    else state.text(name);
    state.closeBlock(node);
  },
  async callout(state, node) {
    await state.renderContent(node, { style: 'IntenseQuote' });
  },
  async details(state, node) {
    await state.renderContent(node);
  },
  async detailsSummary(state, node) {
    await state.renderInline(node);
    state.closeBlock(node, { style: 'DetailsSummary' });
  },
  async detailsContent(state, node) {
    await state.renderContent(node, { style: 'DetailsContent' });
  },
  async tabs(state, node) {
    await state.renderContent(node);
  },
  async tab(state, node) {
    await state.renderContent(node);
  },
  async tabLabel(state, node) {
    await state.renderInline(node);
    state.closeBlock(node, { heading: HeadingLevel.HEADING_4 });
  },
  async tabPanel(state, node) {
    await state.renderContent(node);
  },
  async columns(state, node) {
    await state.renderContent(node);
  },
  async column(state, node) {
    await state.renderContent(node);
  },
  async transclusionSource(state, node) {
    await state.renderContent(node);
  },
  mention(state, node) {
    state.text(`@${node.attrs?.label ?? ''}`);
  },
  status(state, node) {
    state.text(`[${node.attrs?.text ?? ''}]`);
  },
  date(state, node) {
    state.text(node.textContent);
  },
  recentlyUpdated(state, node) {
    if (node.textContent) {
      state.text(node.textContent);
      state.closeBlock(node);
    }
  },
  itemsByLabel(state, node) {
    state.text(node.attrs.heading || 'Pages by label');
    state.closeBlock(node);
  },
  pageBreak(state, node) {
    state.closeBlock(node, { pageBreakBefore: true });
  },
  footnoteReference(state, node) {
    const number =
      Number(node.attrs?.referenceNumber) || state.$footnoteCounter + 1;
    state.$footnoteCounter = Math.max(state.$footnoteCounter, number);
    // seed an empty body so the reference stays valid even if the trailing
    // footnotes list is missing; the footnotes node overwrites it with content
    if (!state.footnotes[number]) {
      state.footnotes[number] = { children: [new Paragraph('')] };
    }
    state.current.push(new FootnoteReferenceRun(number));
  },
  async footnotes(state, node) {
    for (let i = 0; i < node.childCount; i += 1) {
      const item = node.child(i);
      const number =
        Number(String(item.attrs?.id ?? '').replace('fn:', '')) || i + 1;
      await state.footnoteDefinition(item, number);
    }
  },
  // items are consumed by the footnotes handler above
  footnote() {},
  // No usable static export representation: skip without failing.
  subpages() {},
  transclusionReference() {},
  base(state, node) {
    const source = getNotionViewFallback(node.attrs);
    if (!source) return;
    state.current.push(new ExternalHyperlink({
      link: source.href, children: [new TextRun({ text: source.title, style: 'Hyperlink' })],
    }));
    state.closeBlock(node);
  },
};

export const defaultMarks: MarkSerializer = {
  bold() {
    return { bold: true };
  },
  italic() {
    return { italics: true };
  },
  strike() {
    return { strike: true };
  },
  underline() {
    return { underline: {} };
  },
  code() {
    return {
      font: { name: 'Monospace' },
      color: '000000',
      shading: { type: ShadingType.SOLID, color: 'D2D3D2', fill: 'D2D3D2' },
    };
  },
  superscript() {
    return { superScript: true };
  },
  subscript() {
    return { subScript: true };
  },
  link() {
    // Handled specifically in the serializer; Word treats links as nodes.
    return {};
  },
  highlight(_state, _node, mark) {
    const fill = toDocxColor(mark.attrs?.color);
    return fill
      ? { shading: { type: ShadingType.CLEAR, fill } }
      : { highlight: 'yellow' };
  },
  // @tiptap/extension-color stores the color on the textStyle mark.
  textStyle(_state, _node, mark) {
    const color = toDocxColor(mark.attrs?.color);
    return color ? { color } : {};
  },
  // Comments are editor-only; drop the annotation in the export.
  comment() {
    return {};
  },
};

export async function pageNodeToDocxBuffer(
  doc: Node,
  getImageBuffer: DocxImageResolver,
): Promise<Buffer> {
  const serializer = new DocxSerializerAsync(defaultAsyncNodes, defaultMarks);
  const wordDoc = await serializer.serializeAsync(
    doc,
    { getImageBuffer },
    // docx's built-in heading styles are blue (#2E74B5 / #1F4D78). The editor
    // has no heading color, so override the default heading run colors to the
    // normal text color. Sizes/italics mirror docx's own defaults so only the
    // color changes.
    () =>
      ({
        styles: {
          default: {
            document: { paragraph: { spacing: { after: 160 } } },
            heading1: {
              run: { color: '000000', size: 32 },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 240, after: 0 },
              },
            },
            heading2: {
              run: { color: '000000', size: 26 },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
            heading3: {
              run: { color: '000000', size: 24 },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
            heading4: {
              run: { color: '000000', italics: true },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
            heading5: {
              run: { color: '000000' },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
            heading6: {
              run: { color: '000000' },
              paragraph: {
                keepNext: true,
                keepLines: true,
                spacing: { before: 40, after: 0 },
              },
            },
          },
          // Toggle blocks show expanded, without entering the outline as headings do.
          paragraphStyles: [
            {
              id: 'DetailsSummary',
              name: 'Toggle Summary',
              basedOn: 'Normal',
              next: 'DetailsContent',
              quickFormat: true,
              run: { bold: true },
              paragraph: { keepNext: true },
            },
            {
              id: 'DetailsContent',
              name: 'Toggle Content',
              basedOn: 'Normal',
              quickFormat: true,
              paragraph: { indent: { left: 360 } },
            },
          ],
        },
      }) as any,
  );
  return writeDocx(wordDoc);
}
