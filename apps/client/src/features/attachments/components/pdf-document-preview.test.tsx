import { MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PdfDocumentPreview } from "./pdf-document-preview";
const pdf = vi.hoisted(() => ({
  destroy: vi.fn(), cancel: vi.fn(), render: vi.fn(), getDocument: vi.fn(), getPage:vi.fn(),
}));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({GlobalWorkerOptions:{},getDocument:pdf.getDocument}));
vi.mock("./pdf-preview-assets", () => ({PdfPreviewAssets: class {}}));
vi.mock("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url", () => ({default:"/assets/pdf.worker.mjs"}));
vi.mock("react-i18next", () => ({useTranslation:()=>({t:(key:string)=>key})}));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("renders one bounded page at a time and destroys the private document on close", async () => {
  Object.defineProperty(window, "matchMedia", {configurable:true,value:()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()})});
  const document = {numPages:2,getPage:pdf.getPage};
  pdf.getDocument.mockReturnValue({promise:Promise.resolve(document),destroy:pdf.destroy});
  pdf.render.mockImplementation(() => ({promise:Promise.resolve(),cancel:pdf.cancel}));
  pdf.getPage.mockResolvedValue({
    getViewport:({scale}:{scale:number})=>({width:800*scale,height:1000*scale}),
    getTextContent:async()=>({items:[{str:"Private page"}]}),
    cleanup:vi.fn(), render:pdf.render,
  });
  const bytes = new Uint8Array([37,80,68,70]);
  const blob = {arrayBuffer:async()=>bytes.buffer} as Blob;
  const { unmount } = render(<MantineProvider><PdfDocumentPreview file={blob} name="Preview.pdf" onError={vi.fn()}/></MantineProvider>);
  await waitFor(() => expect(pdf.render).toHaveBeenCalledTimes(1));
  const {canvas} = pdf.render.mock.calls[0][0];
  expect(canvas.width * canvas.height).toBeLessThanOrEqual(4_000_000);
  expect(canvas.width).toBeGreaterThan(0);
  expect(pdf.getDocument.mock.calls[0][0].data).toEqual(bytes);
  expect(pdf.getDocument.mock.calls[0][0].url).toBeUndefined();
  expect(pdf.getPage).toHaveBeenCalledWith(1);
  fireEvent.click(screen.getByRole("button",{name:"Next page"}));
  await waitFor(() => expect(pdf.getPage).toHaveBeenCalledWith(2));
  unmount();
  expect(pdf.destroy).toHaveBeenCalled();
});
