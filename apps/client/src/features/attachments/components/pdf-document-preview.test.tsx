import { MantineProvider } from "@mantine/core";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PdfDocumentPreview } from "./pdf-document-preview";
const pdf = vi.hoisted(() => ({
  destroy: vi.fn(), cancel: vi.fn(), render: vi.fn(), getDocument: vi.fn(), getPage:vi.fn(),
}));
const size = vi.hoisted(() => ({ width: 800, height: 500, ref: vi.fn() }));
vi.mock("@mantine/hooks", async (importOriginal) => ({
  ...await importOriginal<typeof import("@mantine/hooks")>(),
  useResizeObserver: () => [size.ref, { width: size.width, height: size.height }],
}));
vi.mock("pdfjs-dist/legacy/build/pdf.mjs", () => ({GlobalWorkerOptions:{},getDocument:pdf.getDocument}));
vi.mock("./pdf-preview-assets", () => ({PdfPreviewAssets: class {}}));
vi.mock("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url", () => ({default:"/assets/pdf.worker.mjs"}));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string, values?: { name: string }) => key.replace("{{name}}", values?.name ?? "") }) }));

const bytes = new Uint8Array([37, 80, 68, 70]);
const file = { arrayBuffer: async () => bytes.buffer } as Blob;
function Preview() {
  return <MantineProvider env="test"><PdfDocumentPreview file={file} name="Preview.pdf" onError={vi.fn()}/></MantineProvider>;
}
function renderedCanvas() {
  return pdf.render.mock.calls.at(-1)![0].canvas as HTMLCanvasElement;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollIntoView", { configurable: true, value: vi.fn() });
  size.width = 800;
  size.height = 500;
  Object.defineProperty(window, "matchMedia", {configurable:true,value:()=>({matches:false,addEventListener:vi.fn(),removeEventListener:vi.fn()})});
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockImplementation(() => size.width);
  vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(() => size.height);
  const document = {numPages:2,getPage:pdf.getPage};
  pdf.getDocument.mockReturnValue({promise:Promise.resolve(document),destroy:pdf.destroy});
  pdf.render.mockImplementation(() => ({promise:Promise.resolve(),cancel:pdf.cancel}));
  pdf.getPage.mockResolvedValue({
    getViewport:({scale}:{scale:number})=>({width:800*scale,height:1000*scale}),
    getTextContent:async()=>({items:[{str:"Private page"}]}),
    cleanup:vi.fn(), render:pdf.render,
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollIntoView");
});

it("fits the available width without shrinking a portrait page to the frame height", async () => {
  render(<Preview/>);
  await waitFor(() => expect(pdf.render).toHaveBeenCalled());
  expect(parseFloat(renderedCanvas().style.width)).toBeCloseTo(776);
  expect(parseFloat(renderedCanvas().style.height)).toBeGreaterThan(size.height);
  expect(screen.getByRole("combobox", { name: "Zoom for Preview.pdf" }).getAttribute("value")).toBe("Fit to width");
});

it("zooms single-page documents and can restore fit to page or fit to width", async () => {
  pdf.getDocument.mockReturnValue({ promise: Promise.resolve({ numPages: 1, getPage: pdf.getPage }), destroy: pdf.destroy });
  render(<Preview/>);
  await waitFor(() => expect(pdf.render).toHaveBeenCalled());
  const initialWidth = parseFloat(renderedCanvas().style.width);
  fireEvent.click(screen.getByRole("button", { name: "Zoom in on Preview.pdf" }));
  await waitFor(() => expect(parseFloat(renderedCanvas().style.width)).toBeGreaterThan(initialWidth));
  fireEvent.click(screen.getByRole("button", { name: "Zoom out on Preview.pdf" }));
  await waitFor(() => expect(parseFloat(renderedCanvas().style.width)).toBeLessThan(initialWidth));
  fireEvent.click(screen.getByRole("combobox", { name: "Zoom for Preview.pdf" }));
  fireEvent.click(await screen.findByRole("option", { name: "Fit to page" }));
  await waitFor(() => expect(parseFloat(renderedCanvas().style.height)).toBeCloseTo(476));
  fireEvent.click(screen.getByRole("combobox", { name: "Zoom for Preview.pdf" }));
  fireEvent.click(await screen.findByRole("option", { name: "Fit to width" }));
  await waitFor(() => expect(parseFloat(renderedCanvas().style.width)).toBeCloseTo(776));
});

it("redraws fit-to-width previews when their container changes size", async () => {
  const view = render(<Preview/>);
  await waitFor(() => expect(pdf.render).toHaveBeenCalled());
  size.width = 500;
  view.rerender(<Preview/>);
  await waitFor(() => expect(parseFloat(renderedCanvas().style.width)).toBeCloseTo(476));
});

it("keeps a large zoom visible while bounding canvas memory and releases the private document on close", async () => {
  size.width = 4000;
  size.height = 2000;
  vi.stubGlobal("devicePixelRatio", 3);
  const { unmount } = render(<Preview/>);
  await waitFor(() => expect(pdf.render).toHaveBeenCalled());
  const canvas = renderedCanvas();
  expect(canvas.width * canvas.height).toBeLessThanOrEqual(4_000_000);
  expect(Math.max(canvas.width, canvas.height)).toBeLessThanOrEqual(4096);
  expect(parseFloat(canvas.style.width)).toBeCloseTo(3976);
  expect(pdf.getDocument.mock.calls[0][0].data).toEqual(bytes);
  expect(pdf.getDocument.mock.calls[0][0].url).toBeUndefined();
  expect(pdf.getPage).toHaveBeenCalledWith(1);
  fireEvent.click(screen.getByRole("button", { name: "Next page of Preview.pdf" }));
  await waitFor(() => expect(pdf.getPage).toHaveBeenCalledWith(2));
  unmount();
  expect(pdf.destroy).toHaveBeenCalled();
});
