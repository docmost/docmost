import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import {
  ExportHtmlBlock,
  ExportMetadata,
} from '../../../common/helpers/types/export-metadata.types';
import {
  HTML_BLOCK_MAX_BYTES,
  HTML_BLOCK_TOO_LARGE_MESSAGE,
} from '../../../common/helpers/prosemirror/html-block.constants';
import { encodeFilePath } from './import.utils';

type BlockSize = Pick<ExportHtmlBlock, 'width' | 'height'>;
type BlockFile = { path: string } & BlockSize;

// Match metadata against files discovered in this archive. Never open a path
// supplied by the metadata or by an arbitrary link in an imported page.
export function indexHtmlBlockFiles(
  extractDir: string,
  allFiles: string[],
  metadata: ExportMetadata | null,
) {
  const blockPaths = new Set<string>();
  const blockFilesByPage = new Map<string, Map<string, BlockFile>>();
  const owners = Object.entries(metadata?.pages ?? {}).filter(([, entry]) =>
    Array.isArray(entry?.htmlBlocks),
  );
  if (!owners.length) return { blockPaths, blockFilesByPage };

  const files = new Map<string, string>();
  for (const file of allFiles) {
    const relative = path.relative(extractDir, file).split(path.sep).join('/');
    files.set(encodeFilePath(relative), file);
  }

  for (const [page, entry] of owners) {
    const pageFile = files.get(page);
    if (!pageFile) continue;
    const directory = page.slice(0, page.lastIndexOf('/') + 1);
    const blocks = new Map<string, BlockFile>();
    for (const block of entry.htmlBlocks) {
      const href = block?.href;
      if (
        typeof href !== 'string' ||
        !/^HTML%20blocks(?:%20\d+)?\/html-block-\d+\.html$/.test(href)
      ) {
        continue;
      }

      const key = directory + href;
      const file = files.get(key);
      if (!file || metadata.pages[key] || blockPaths.has(file)) continue;
      blockPaths.add(file);
      blocks.set(href, {
        path: file,
        width:
          Number.isSafeInteger(block.width) && block.width > 0
            ? block.width
            : undefined,
        height: Number.isSafeInteger(block.height) ? block.height : undefined,
      });
    }
    if (blocks.size) blockFilesByPage.set(pageFile, blocks);
  }
  return { blockPaths, blockFilesByPage };
}

export async function readHtmlBlockFiles(files?: Map<string, BlockFile>) {
  if (!files) return;
  const contents = new Map<string, { content: string } & BlockSize>();
  for (const [href, file] of files) {
    const stat = await fs.lstat(file.path);
    if (!stat.isFile()) continue;
    if (stat.size > HTML_BLOCK_MAX_BYTES) {
      throw new Error(`${href}: ${HTML_BLOCK_TOO_LARGE_MESSAGE}`);
    }
    const content = await fs.readFile(file.path, 'utf8');
    contents.set(href, { content, width: file.width, height: file.height });
  }
  return contents;
}
