const assets = import.meta.glob<string>([
  "/node_modules/pdfjs-dist/cmaps/*.bcmap",
  "/node_modules/pdfjs-dist/standard_fonts/*.{ttf,pfb}",
  "/node_modules/pdfjs-dist/wasm/{openjpeg,jbig2,qcms_bg}.wasm",
], { eager: true, query: "?url&no-inline", import: "default" });

const directories = new Map([
  ["cMapUrl", "cmaps"], ["standardFontDataUrl", "standard_fonts"], ["wasmUrl", "wasm"],
]);

// Resolve PDF.js fonts, CMaps and image decoders exclusively from the packaged assets.
export class PdfPreviewAssets {
  async fetch({kind, filename}: {kind: string; filename: string}) {
    const directory = directories.get(kind);
    const url = assets["/node_modules/pdfjs-dist/" + directory + "/" + filename];
    if (!directory || !url) throw new Error("Unknown PDF resource");
    const response = await fetch(url);
    if (!response.ok) throw new Error("PDF resource unavailable");
    return new Uint8Array(await response.arrayBuffer());
  }
}
