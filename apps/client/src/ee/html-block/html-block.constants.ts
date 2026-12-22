export const HTML_BLOCK_MAX_BYTES = 2 * 1024 * 1024;

export const HTML_BLOCK_MESSAGE_TYPE = "docmost:html-block:height";

export const HTML_BLOCK_MIN_HEIGHT = 40;

export const HTML_BLOCK_MAX_FIT_HEIGHT = 12000;

export const HTML_BLOCK_DEFAULT_FIXED_HEIGHT = 480;

export const HTML_BLOCK_MIN_FIXED_HEIGHT = 80;

export const HTML_BLOCK_MAX_FIXED_HEIGHT = 4000;

export const HTML_BLOCK_LOADING_HEIGHT = 160;

export const HTML_BLOCK_SANDBOX =
  "allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox";

export const HTML_BLOCK_PDF_SANDBOX = "allow-scripts";

export const VALID_SANDBOX_FLAGS: ReadonlySet<string> = new Set([
  "allow-downloads",
  "allow-forms",
  "allow-modals",
  "allow-orientation-lock",
  "allow-pointer-lock",
  "allow-popups",
  "allow-popups-to-escape-sandbox",
  "allow-presentation",
  "allow-same-origin",
  "allow-scripts",
  "allow-top-navigation",
  "allow-top-navigation-by-user-activation",
  "allow-top-navigation-to-custom-protocols",
]);

export const HTML_BLOCK_ALLOW = "clipboard-write; fullscreen";

export const HTML_BLOCK_SUSPICION_GROWTHS = 8;

export const HTML_BLOCK_GROWTH_WINDOW_MS = 2000;

export const HTML_BLOCK_PROBE_MS = 150;

export const HTML_BLOCKS_DISABLED_MESSAGE =
  "HTML blocks are disabled in this workspace";

export const HTML_BLOCK_PREVIEW_DELAY_MS = 500;

export const HTML_BLOCK_EDITOR_SKELETON_WIDTHS = [
  "42%",
  "68%",
  "55%",
  "74%",
  "36%",
  "61%",
  "48%",
  "30%",
];
