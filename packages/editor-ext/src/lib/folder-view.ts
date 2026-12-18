export type FolderView = 'list' | 'gallery';

export function normalizeFolderView(view: unknown): FolderView {
  return view === 'gallery' ? 'gallery' : 'list';
}

export const folderViewAttribute = {
  default: 'list',
  parseHTML: (element: HTMLElement) => normalizeFolderView(element.getAttribute('data-view')),
  renderHTML: (attrs: { view?: FolderView }) => ({ 'data-view': normalizeFolderView(attrs.view) }),
};
