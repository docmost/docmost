const SIDE_GUTTER = 8;

// The sidebar and aside cover main's padding; stay SIDE_GUTTER clear of them.
function sideInset(padding = "0") {
  return Math.max(SIDE_GUTTER, parseFloat(padding) - SIDE_GUTTER);
}

// Extend the scroll viewport on both sides (toward AppShell.Main's
// edges), but offset the grid content with padding-left = extendLeft
// so the first cell still lines up with page-content on load.
export function applyExtension(wrapper: HTMLDivElement) {
  const rect = wrapper.getBoundingClientRect();
  if (rect.width === 0) return;

  const main = wrapper.closest("main") as HTMLElement | null;
  const mainRect = main?.getBoundingClientRect();
  const mainStyle = main ? getComputedStyle(main) : undefined;
  const targetLeft = (mainRect?.left ?? 0) + sideInset(mainStyle?.paddingLeft);
  const targetRight = mainRect
    ? mainRect.right - sideInset(mainStyle?.paddingRight)
    : window.innerWidth - SIDE_GUTTER;

  const extendLeft = Math.max(0, rect.left - targetLeft);
  const extendRight = Math.max(0, targetRight - rect.right);

  wrapper.style.setProperty("--embed-extend-l", `${extendLeft}px`);
  wrapper.style.setProperty("--embed-extend-r", `${extendRight}px`);
  wrapper.style.setProperty("--embed-grid-pad-left", `${extendLeft}px`);
  // Symmetric right-side padding so the user can pan past the last
  // column into empty space.
  // This gives the table breathing room on the right when scrolled fully right.
  wrapper.style.setProperty("--embed-grid-pad-right", `${extendRight}px`);
  // Inline sticky band clears whatever fixed surface sits above the editor —
  // the page header AND the fixed formatting toolbar. `--editor-pin-offset`
  // is the same offset the default ProseMirror table header-pin uses
  // (published by pinOffsetWatcher); fall back to the page-header height.
  // Standalone leaves --sticky-band-top unset (resolves to the rule default
  // of 0).
  wrapper.style.setProperty(
    "--sticky-band-top",
    "var(--editor-pin-offset, var(--page-header-height))",
  );
}
