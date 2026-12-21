import type { FolderView } from '../folder-view';

export const STORAGE_SELECTION_LIMIT = 100;

export type CloudStorageProvider = 'box' | 'dropbox';

export type CloudFileItem = { itemId: string; name: string; webUrl: string };
export type CloudFolderAttributes = CloudFileItem & {
  provider: CloudStorageProvider;
  view: FolderView;
};
export type CloudFileAttributes = {
  provider: CloudStorageProvider;
  items: CloudFileItem[];
  width: number;
  height: number;
  align: 'left' | 'center' | 'right';
  pendingKey: string | null;
};

export function isCloudStorageProvider(value: unknown): value is CloudStorageProvider {
  return value === 'box' || value === 'dropbox';
}

// Preserve escapes and sharing-link query parameters; never decode a provider URL.
export function sanitizeCloudStorageUrl(value: unknown, provider: unknown): string {
  if (!isCloudStorageProvider(provider) || typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed.startsWith('https://') || /[\u0000-\u0020\\]/.test(trimmed)) return '';
  try {
    const url = new URL(trimmed);
    if (url.username || url.password || (url.port && url.port !== '443')) return '';
    const allowed =
      provider === 'box'
        ? url.hostname === 'box.com' || url.hostname.endsWith('.box.com')
        : url.hostname === 'dropbox.com' || url.hostname === 'www.dropbox.com';
    return allowed ? trimmed : '';
  } catch {
    return '';
  }
}

export function sanitizeCloudItemId(value: unknown, provider: unknown): string {
  if (typeof value !== 'string') return '';
  if (provider === 'box') return /^\d{1,64}$/.test(value) ? value : '';
  if (provider === 'dropbox') return /^id:[A-Za-z0-9_-]{1,128}$/.test(value) ? value : '';
  return '';
}

export function sanitizeCloudFileItems(value: unknown, provider: unknown): CloudFileItem[] {
  if (!Array.isArray(value) || !isCloudStorageProvider(provider)) return [];
  const seen = new Set<string>();
  return value.slice(0, STORAGE_SELECTION_LIMIT).flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const itemId = sanitizeCloudItemId(raw.itemId, provider);
    const webUrl = sanitizeCloudStorageUrl(raw.webUrl, provider);
    if (!itemId || !webUrl || seen.has(itemId)) return [];
    seen.add(itemId);
    return [{ itemId, webUrl, name: typeof raw.name === 'string' ? raw.name.slice(0, 1024) : '' }];
  });
}

export const cloudProviderAttribute = {
  default: 'box',
  parseHTML: (element: HTMLElement) => {
    const provider = element.getAttribute('data-provider');
    return isCloudStorageProvider(provider) ? provider : null;
  },
  renderHTML: (attrs: { provider: unknown }) => ({
    'data-provider': isCloudStorageProvider(attrs.provider) ? attrs.provider : '',
  }),
};

export function cloudDimension(value: unknown, fallback: number): number {
  if (typeof value !== 'number' && typeof value !== 'string') return fallback;
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) && number >= 160 ? Math.min(number, 2000) : fallback;
}
