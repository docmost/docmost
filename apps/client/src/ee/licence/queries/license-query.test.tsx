import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getLicenseInfo,
  removeLicense,
} from "@/ee/licence/services/license-service";
import { useLicenseInfo, useRemoveLicenseMutation } from "./license-query";

vi.mock("@/ee/licence/services/license-service", () => ({
  getLicenseInfo: vi.fn(),
  removeLicense: vi.fn(),
  activateLicense: vi.fn(),
}));

let queryClient: QueryClient;

function wrapper({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}

describe("license queries", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient();
  });

  it.each([400, 404])("does not retry license info on %i", async (status) => {
    vi.mocked(getLicenseInfo).mockRejectedValue({ response: { status } });
    const { result } = renderHook(() => useLicenseInfo(), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(getLicenseInfo).toHaveBeenCalledTimes(1);
  });

  it("clears cached license info after removal", async () => {
    vi.mocked(removeLicense).mockResolvedValue(undefined);
    queryClient.setQueryData(["license"], { id: "lic_1" });
    const { result } = renderHook(() => useRemoveLicenseMutation(), {
      wrapper,
    });
    await act(() => result.current.mutateAsync());
    expect(queryClient.getQueryData(["license"])).toBeUndefined();
  });
});
