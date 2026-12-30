import * as path from 'path';

export const DEFAULT_TRASH_RETENTION_DAYS = 30;
export const MAX_TRASH_RETENTION_DAYS = 36500;

export const APP_DATA_PATH = 'data';
const LOCAL_STORAGE_DIR = `${APP_DATA_PATH}/storage`;

export const LOCAL_STORAGE_PATH = path.resolve(
  process.cwd(),
  '..',
  '..',
  LOCAL_STORAGE_DIR,
);

export function getPageTitle(
  title: string | null | undefined,
  isBase?: boolean,
): string {
  return title || (isBase ? 'Untitled base' : 'untitled');
}
