import { getEmbedUrlAndProvider } from '@docmost/editor-ext';
import { Logger } from '@nestjs/common';
import * as path from 'path';
import { v7 } from 'uuid';
import { InsertableBacklink } from '@docmost/db/types/entity.types';
import { Cheerio, CheerioAPI } from 'cheerio';
import { loadImportHtml, normalizeImportDates } from './import-dates';
import { applyConfluenceMarginLeftIndent } from './confluence-indent';
import { formatConfluenceRecentUpdates } from './confluence-recently-updated';
import slugify from '@sindresorhus/slugify';
import { normalizeTableColumnWidths } from './table-utils';

export { applyConfluenceMarginLeftIndent };

// Check if text contains Unicode characters (for emojis/icons)
function isUnicodeCharacter(text: string): boolean {
  return text.length > 0 && text.codePointAt(0)! > 127; // Non-ASCII characters
}

// Newer Notion exports keep emoji icons in data-emoji, not in the text.
function notionIconText($icon: Cheerio<any>): string {
  return ($icon.attr('data-emoji') || $icon.text()).trim();
}

export async function formatImportHtml(opts: {
  html: string;
  currentFilePath: string;
  filePathToPageMetaMap: Map<
    string,
    { id: string; title: string; slugId: string }
  >;
  creatorId: string;
  sourcePageId: string;
  workspaceId: string;
  pageDir?: string;
  attachmentCandidates?: string[];
  spaceSlug?: string;
  spaceId?: string;
}): Promise<{
  html: string;
  backlinks: InsertableBacklink[];
  pageIcon?: string;
}> {
  const {
    html,
    currentFilePath,
    filePathToPageMetaMap,
    creatorId,
    sourcePageId,
    workspaceId,
  } = opts;
  const $: CheerioAPI = loadImportHtml(html);
  const $root: Cheerio<any> = $.root();

  let pageIcon: string | null = null;
  // extract notion page icon
  const headerIconSpan = $root.find('header .page-header-icon .icon');

  if (headerIconSpan.length > 0) {
    const iconText = notionIconText(headerIconSpan);
    if (iconText && isUnicodeCharacter(iconText)) {
      pageIcon = iconText;
    }
  }

  normalizeImportHtml($, $root, opts.spaceId);

  const backlinks = await rewriteInternalLinksToMentionHtml(
    $,
    $root,
    currentFilePath,
    filePathToPageMetaMap,
    creatorId,
    sourcePageId,
    workspaceId,
    opts.spaceSlug,
  );

  return {
    html: $root.html() || '',
    backlinks,
    pageIcon: pageIcon || undefined,
  };
}

/**
 * Contextless HTML cleanup shared by every import path.
 * - notionFormatter: no-op on non-Notion HTML (class-selector-based).
 * - xwikiFormatter: no-op on non-XWiki HTML (looks for #xwikicontent).
 * - defaultHtmlFormatter: table column widths + provider auto-embeds.
 *
 * Does NOT run rewriteInternalLinksToMentionHtml — that requires zip context.
 */
export function normalizeImportHtml(
  $: CheerioAPI,
  $root: Cheerio<any>,
  spaceId?: string,
): void {
  normalizeImportDates($, $root);
  formatConfluenceRecentUpdates($, $root, spaceId);
  notionFormatter($, $root);
  xwikiFormatter($, $root);
  defaultHtmlFormatter($, $root);
}

export function xwikiFormatter($: CheerioAPI, $root: Cheerio<any>) {
  const $content = $root.find('#xwikicontent');
  if ($content.length) {
    $root.children().remove();
    $root.append($content.contents());
  }
}

const sectionAnchorSelector = 'span[data-type="section-anchor"]';

function isBareLink($el: Cheerio<any>): boolean {
  const href = $el.attr('href')?.trim();
  const text = $el.text().trim();
  return !!href && text === href && !$el.find(sectionAnchorSelector).length;
}

export function defaultHtmlFormatter($: CheerioAPI, $root: Cheerio<any>) {
  normalizeTableColumnWidths($, $root);
  applyConfluenceMarginLeftIndent($, $root);

  // Auto-embed only bare links (text equals href) that are the sole meaningful
  // child of their parent block. Anything else stays an inline link.
  $root.find('a[href]').each((_, el) => {
    const $el = $(el);
    if ($el.find('img').length) {
      const paragraph = $el.parent('p:not([id], [data-id])');
      // A block image in its own paragraph would otherwise create a blank line.
      if (
        paragraph.length &&
        !paragraph.children('br').length &&
        isStandaloneLink($el)
      ) {
        paragraph.replaceWith($el);
      }
      return;
    }
    const url = $el.attr('href')!;
    const { provider } = getEmbedUrlAndProvider(url);
    if (provider === 'iframe' || !isBareLink($el)) return;
    if (!isStandaloneLink($el)) return;

    const embed = `<div data-type=\"embed\" data-src=\"${url}\" data-provider=\"${provider}\" data-align=\"center\" data-width=\"640\" data-height=\"480\"></div>`;
    $el.replaceWith(embed);
  });

  $root.find('iframe[src]').each((_, el) => {
    const $el = $(el);
    const url = $el.attr('src')!;
    const { provider } = getEmbedUrlAndProvider(url);

    const embed = `<div data-type=\"embed\" data-src=\"${url}\" data-provider=\"${provider}\" data-align=\"center\" data-width=\"640\" data-height=\"480\"></div>`;
    $el.replaceWith(embed);
  });
}

function isStandaloneLink($link: Cheerio<any>): boolean {
  const block = $link.closest(
    'p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, div, figcaption, section, article, body',
  ).get(0);
  let current = $link;
  while (current.length && current.get(0) !== block) {
    const parent = current.parent();
    const hasSibling = parent.contents().toArray().some((node) => {
      if (node === current.get(0)) return false;
      if (node.type === 'text') return !!node.data.trim();
      return node.type === 'tag' && node.name !== 'br';
    });
    if (hasSibling) return false;
    current = parent;
  }
  return true;
}

const COLUMN_LAYOUTS = [
  '',
  '',
  'two_equal',
  'three_equal',
  'four_equal',
  'five_equal',
] as const;

export function notionFormatter($: CheerioAPI, $root: Cheerio<any>) {
  // remove page header icon and cover image
  $root.find('.page-header-icon').remove();
  $root.find('.page-cover-image').remove();

  // remove empty description paragraphs
  $root.find('p.page-description').each((_, el) => {
    if (!$(el).text().trim()) $(el).remove();
  });

  // columns, converted in place so the nested lists found here stay in the page
  $root.find('div.column-list').each((_, el) => {
    const $list = $(el);
    // current exports wrap each column in a display:contents div
    $list.children('div[style*="display:contents"]').each((_, wrapper) => {
      $(wrapper).replaceWith($(wrapper).contents());
    });
    const $cols = $list.children('div.column');

    if ($cols.length <= 1) {
      $list.replaceWith($cols.contents());
      return;
    }

    const layout = COLUMN_LAYOUTS[$cols.length] ?? 'two_equal';
    $list.contents().not($cols).remove();
    $cols.each((_, col) => {
      const $col = $(col);
      $col.children('div[style*="display:contents"]').each((_, wrapper) => {
        $(wrapper).replaceWith($(wrapper).contents());
      });
      col.attribs = { 'data-type': 'column' };
    });
    el.attribs = { 'data-type': 'columns', 'data-layout': layout };
  });

  // block math → mathBlock
  $root.find('figure.equation').each((_: any, fig: any) => {
    const $fig = $(fig);
    const tex = $fig
      .find('annotation[encoding="application/x-tex"]')
      .text()
      .trim();
    const $math = $('<div>')
      .attr('data-type', 'mathBlock')
      .attr('data-katex', 'true')
      .text(tex);
    $fig.replaceWith($math);
  });

  // inline math → mathInline
  $root.find('span.notion-text-equation-token').each((_, tok) => {
    const $tok = $(tok);
    const $prev = $tok.prev('style');
    if ($prev.length) $prev.remove();
    const tex = $tok
      .find('annotation[encoding="application/x-tex"]')
      .text()
      .trim();
    const $inline = $('<span>')
      .attr('data-type', 'mathInline')
      .attr('data-katex', 'true')
      .text(tex);
    $tok.replaceWith($inline);
  });

  // callouts
  $root
    .find('figure.callout, aside.callout')
    .get()
    .reverse()
    .forEach((el) => {
      const $callout = $(el);
      const $wrapper = $('<div>')
        .attr('data-type', 'callout')
        .attr('data-callout-type', 'info');

      // Notion's icon sits alone in the first div; anything else is content.
      const $iconBox = $callout.children('div').first();
      const $icon = $iconBox.children('.icon');
      const isIconBox =
        $icon.length === 1 &&
        $iconBox.children().length === 1 &&
        $iconBox.text().trim() === $icon.text().trim();

      const icon =
        $callout.attr('data-notion-callout-icon') ||
        (isIconBox ? notionIconText($icon) : '');
      if (isUnicodeCharacter(icon)) $wrapper.attr('data-callout-icon', icon);
      if (isIconBox) $iconBox.remove();

      $callout.children('div[style*="width:100%"]').each((_, body) => {
        $(body).replaceWith($(body).contents());
      });
      $wrapper.append($callout.contents());
      $callout.replaceWith($wrapper);
    });

  // to-do lists, innermost first so nested to-dos convert before moving
  $root
    .find('ul.to-do-list')
    .get()
    .reverse()
    .forEach((list) => {
      const $old = $(list);
      const $new = $('<ul>').attr('data-type', 'taskList');
      $old.children('li').each((_, li) => {
        const $li = $(li);
        const isChecked = $li.children('.checkbox.checkbox-on').length > 0;
        const $text = $li
          .children(
            'span.to-do-children-unchecked, span.to-do-children-checked',
          )
          .first();
        const $taskItem = $('<li>')
          .attr('data-type', 'taskItem')
          .attr('data-checked', String(isChecked));
        const $label = $('<label>');
        const $input = $('<input>').attr('type', 'checkbox');
        if (isChecked) $input.attr('checked', '');
        $label.append($input, $('<span>'));
        const $container = $('<div>').append(
          $('<p>').append($text.contents()),
          $li.children('div.indented').contents(),
        );
        $taskItem.append($label, $container);
        $new.append($taskItem);
      });
      $old.replaceWith($new);
    });

  // tabs, before toggles: each tab page is a details element
  $root
    .find('[data-notion-tab-container]')
    .get()
    .reverse()
    .forEach((el) => {
      const $container = $(el);
      const $tabs = $('<div>').attr('data-type', 'tabs');
      $container.children('[data-notion-tab-page]').each((_, page) => {
        const $page = $(page);
        const $summary = $page.children('summary').first();
        const $label = $('<div>')
          .attr('data-type', 'tabLabel')
          .text($summary.text().trim());
        $summary.remove();
        const $panel = $('<div>')
          .attr('data-type', 'tabPanel')
          .append($page.contents());
        $tabs.append($('<div>').attr('data-type', 'tab').append($label, $panel));
      });
      $container.replaceWith($tabs);
    });

  // toggles; the body goes in one container, or each wrapped block after the first falls out
  $root
    .find('ul.toggle > li > details, details:has(> div.indented)')
    .get()
    .reverse()
    .forEach((det) => {
      const $det = $(det);
      const $summary = $det.children('summary').first();
      // toggle headings: a toggle title holds text only
      $summary.children('h1, h2, h3, h4, h5, h6').each((_, heading) => {
        $(heading).replaceWith($(heading).contents());
      });
      $det.append(
        $('<div>')
          .attr('data-type', 'detailsContent')
          .append($det.contents().not($summary)),
      );

      const $li = $det.parent('li');
      const $ul = $li.parent('ul.toggle');
      if (!$ul.length) return;
      $ul.before($det);
      if (!$li.children().length) $li.remove();
      if (!$ul.children().length) $ul.remove();
    });

  // bookmarks
  $root
    .find('figure')
    .filter((_, fig) => $(fig).find('a.bookmark.source').length > 0)
    .get()
    .reverse()
    .forEach((fig) => {
      const $fig = $(fig);
      const $link = $fig.find('a.bookmark.source').first();
      if (!$link.length) return;

      const href = $link.attr('href')!;
      const title = $link.find('.bookmark-title').text().trim() || href;

      const $newAnchor = $('<a>')
        .addClass('bookmark source')
        .attr('href', href)
        .append($('<div>').addClass('bookmark-info').text(title));

      $fig.replaceWith($newAnchor);
    });

  // remove user icons
  $root.find('span.user img.user-icon').remove();

  // remove page icons from links to pages, so they read as the page title
  $root
    .find('figure.link-to-page .icon, a[data-notion-page-id] .icon')
    .remove();

  // remove toc
  $root.find('nav.table_of_contents').remove();
}

export function unwrapFromParagraph($: CheerioAPI, $node: Cheerio<any>) {
  // Keep track of processed wrappers to avoid infinite loops
  const processedWrappers = new Set<any>();

  let $wrapper = $node.closest('p, a');
  while ($wrapper.length) {
    const wrapperElement = $wrapper.get(0);

    // If we've already processed this wrapper, break to avoid infinite loop
    if (processedWrappers.has(wrapperElement)) {
      break;
    }

    processedWrappers.add(wrapperElement);

    // Check if the wrapper contains only whitespace and our target node
    const hasOnlyTargetNode =
      $wrapper.contents().filter((_, el) => {
        const $el = $(el);
        // Skip whitespace-only text nodes. NodeType 3 = text node
        if (el.nodeType === 3 && !$el.text().trim()) {
          return false;
        }
        // Return true if this is not our target node
        return !$el.is($node) && !$node.is($el);
      }).length === 0;

    if (hasOnlyTargetNode) {
      // Replace the wrapper entirely with our node
      $wrapper.replaceWith($node);
    } else {
      // Move the node to before the wrapper, preserving other content
      $wrapper.before($node);
    }

    // look again for any new wrapper around $node
    $wrapper = $node.closest('p, a');
  }
}

export async function rewriteInternalLinksToMentionHtml(
  $: CheerioAPI,
  $root: Cheerio<any>,
  currentFilePath: string,
  filePathToPageMetaMap: Map<
    string,
    { id: string; title: string; slugId: string }
  >,
  creatorId: string,
  sourcePageId: string,
  workspaceId: string,
  spaceSlug?: string,
): Promise<InsertableBacklink[]> {
  const normalize = (p: string) => p.replace(/\\/g, '/');
  const backlinks: InsertableBacklink[] = [];

  $root.find('a[href]').each((_, el) => {
    const $a = $(el);
    const raw = $a.attr('href')!;
    if (raw.startsWith('http') || raw.startsWith('/api/')) return;
    let decodedRaw = raw;
    try {
      decodedRaw = decodeURIComponent(raw);
    } catch (err) {
      Logger.warn(
        `URI malformed in page ${currentFilePath}: ${raw}. Falling back to raw path.`,
        'ImportFormatter',
      );
    }

    const resolved = normalize(
      path.join(path.dirname(currentFilePath), decodedRaw),
    );
    const meta = filePathToPageMetaMap.get(resolved);
    if (!meta) return;

    const linkText = $a.text().trim();
    const titleMatch =
      linkText === meta.title ||
      linkText === meta.title?.trim();

    if (
      titleMatch &&
      !$a.find(`img, time[data-type="date"], ${sectionAnchorSelector}`).length
    ) {
      const mentionId = v7();
      const $mention = $('<span>')
        .attr({
          'data-type': 'mention',
          'data-id': mentionId,
          'data-entity-type': 'page',
          'data-entity-id': meta.id,
          'data-label': meta.title,
          'data-slug-id': meta.slugId,
          'data-creator-id': creatorId,
        })
        .text(meta.title);
      $a.replaceWith($mention);
    } else {
      const titleSlug = slugify(meta.title?.substring(0, 70) || 'untitled');
      const pageSlug = `${titleSlug}-${meta.slugId}`;
      const internalHref = spaceSlug
        ? `/s/${spaceSlug}/p/${pageSlug}`
        : `/p/${pageSlug}`;

      $a.attr('href', internalHref);
      $a.attr('data-internal', 'true');
    }

    backlinks.push({ sourcePageId, targetPageId: meta.id, workspaceId });
  });

  return backlinks;
}
