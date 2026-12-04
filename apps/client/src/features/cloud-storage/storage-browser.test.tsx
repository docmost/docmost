import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { StorageBrowser } from "./storage-browser";
import { storageApi, type StorageItem } from "./storage-service";
vi.mock("./storage-service", async importActual => ({
  ...await importActual<typeof import("./storage-service")>(), storageApi:{page:vi.fn()},
}));
vi.mock("react-i18next", () => ({useTranslation:()=>({t:(s:string,p?:Record<string,string>)=>s.replace(/{{(\w+)}}/g,(_,k)=>p?.[k]??"")})}));
Object.defineProperty(window, "matchMedia", {configurable:true,value:(media:string)=>({
  media, matches:false, addEventListener:vi.fn(),removeEventListener:vi.fn(),addListener:vi.fn(),removeListener:vi.fn(),
})});
afterEach(() => { cleanup(); vi.mocked(storageApi.page).mockReset(); });
const folder:StorageItem={provider:"box",kind:"folder",itemId:"1",name:"Reports",webUrl:"https://app.box.com/folder/1"};
const file:StorageItem={...folder,kind:"file",itemId:"2",name:"Plan.pdf",webUrl:"https://app.box.com/file/2"};
function mount() {
  const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
  return render(<QueryClientProvider client={client}><MantineProvider><StorageBrowser session={{provider:"box",key:"viewer"}} root={folder} view="list" onFile={vi.fn()}/></MantineProvider></QueryClientProvider>);
}
it("loads additional pages within an embedded folder and bounds navigation to that folder",async()=>{
  const sub={...folder,itemId:"3",name:"Archive"};
  vi.mocked(storageApi.page).mockResolvedValueOnce({items:[sub],nextCursor:"next"}).mockResolvedValueOnce({items:[file]}).mockResolvedValueOnce({items:[]});
  mount();
  fireEvent.click(await screen.findByRole("button",{name:"Load more"}));
  expect(await screen.findByRole("button",{name:/Plan.pdf/})).toBeTruthy();
  expect(storageApi.page).toHaveBeenCalledWith("box","1","","next",expect.anything());
  fireEvent.click(screen.getByRole("button",{name:/Archive/}));
  await waitFor(()=>expect(storageApi.page).toHaveBeenCalledWith("box","3","",undefined,expect.anything()));
  expect(screen.getByRole("button",{name:"Reports"})).toBeTruthy();
  expect(screen.queryByRole("button",{name:"Box"})).toBeNull();
});
it("refreshes an expired continuation from page one, then uses the new cursor", async () => {
  const archive = {...folder, itemId:"3", name:"Old contents"};
  const page = vi.mocked(storageApi.page);
  page.mockClear()
    .mockResolvedValueOnce({items:[archive], nextCursor:"expired"})
    .mockRejectedValueOnce({isAxiosError:true, response:{data:{code:"bad_request"}}})
    .mockResolvedValueOnce({items:[{...archive,name:"New contents"}], nextCursor:"fresh"})
    .mockResolvedValueOnce({items:[file]});
  mount();
  fireEvent.click(await screen.findByRole("button", {name:"Load more"}));
  fireEvent.click(await screen.findByRole("button", {name:"Refresh"}));
  await screen.findByText("New contents");
  expect(screen.queryByText("Old contents")).toBeNull();
  fireEvent.click(await screen.findByRole("button", {name:"Load more"}));
  await screen.findByText(file.name);
  expect(page.mock.calls.map(([, , , cursor]) => cursor)).toEqual([undefined, "expired", undefined, "fresh"]);
});
it("retries a transient continuation error with the same cursor", async () => {
  const page = vi.mocked(storageApi.page);
  page.mockClear()
    .mockResolvedValueOnce({items:[folder], nextCursor:"next"})
    .mockRejectedValueOnce({isAxiosError:true, response:{data:{code:"provider_error"}}})
    .mockResolvedValueOnce({items:[file]});
  mount();
  fireEvent.click(await screen.findByRole("button", {name:"Load more"}));
  fireEvent.click(await screen.findByRole("button", {name:"Retry"}));
  await screen.findByText(file.name);
  expect(page.mock.calls.map(([, , , cursor]) => cursor)).toEqual([undefined, "next", "next"]);
});
it("discards a pending search when navigating out of its folder", async () => {
  let finishSearch!: (page: {items: StorageItem[]}) => void;
  const archive = {...folder, itemId:"3", name:"Archive"};
  vi.mocked(storageApi.page).mockImplementation(async (_provider, folderId, query) => {
    if (query) return new Promise(resolve => { finishSearch = resolve; });
    return {items: folderId === "1" ? [archive] : []};
  });
  mount();
  fireEvent.click(await screen.findByRole("button",{name:"Archive"}));
  fireEvent.change(screen.getByRole("textbox",{name:"Search Archive"}), {target:{value:"Plan"}});
  await waitFor(() => expect(storageApi.page).toHaveBeenCalledWith("box","3","Plan",undefined,expect.anything()));
  fireEvent.click(screen.getByRole("button",{name:"Reports"}));
  await screen.findByRole("button",{name:"Archive"});
  await act(async () => { finishSearch({items:[file]}); });
  expect(screen.queryByText("Plan.pdf")).toBeNull();
});
it("shows provider denial without offering to reconnect or disclosing previous rows",async()=>{
  vi.mocked(storageApi.page).mockRejectedValueOnce({isAxiosError:true,response:{data:{code:"forbidden"}}});
  mount();
  expect(await screen.findByText(/do not have access/i)).toBeTruthy();
  expect(screen.queryByRole("link",{name:/Connect/i})).toBeNull();
  expect(screen.queryByText("Plan.pdf")).toBeNull();
});
